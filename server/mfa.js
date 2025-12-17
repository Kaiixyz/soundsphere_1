const nodemailer = require('nodemailer');
const crypto = require('crypto');

// Email transporter configuration
const createTransporter = () => {
  // Check if Gmail credentials are available, otherwise fall back to Ethereal for testing
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD
      }
    });
  } else {
    // Fallback to Ethereal for development/testing
    console.warn('Gmail credentials not found, using Ethereal for testing. Set GMAIL_USER and GMAIL_APP_PASSWORD in .env for production.');
    return nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: 'test@ethereal.email', // Will be replaced with test account
        pass: 'test'
      }
    });
  }
};

// Generate a 6-digit OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Hash OTP for storage
const hashOTP = (otp) => {
  return crypto.createHash('sha256').update(otp).digest('hex');
};

// Send OTP email
const sendOTPEmail = async (email, otp) => {
  const transporter = createTransporter();

  const mailOptions = {
    from: process.env.GMAIL_USER || 'test@ethereal.email',
    to: email,
    subject: 'SoundSphere - Your Verification Code',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #6c5ce7;">SoundSphere Verification</h2>
        <p>Your verification code is:</p>
        <div style="background-color: #f8f9fa; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: bold; color: #6c5ce7; letter-spacing: 4px;">${otp}</span>
        </div>
        <p>This code will expire in 10 minutes.</p>
        <p>If you didn't request this code, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #dee2e6; margin: 20px 0;">
        <p style="color: #6c757d; font-size: 12px;">SoundSphere - Secure Audio Platform</p>
      </div>
    `
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`OTP email sent to ${email}`);
    if (process.env.GMAIL_USER) {
      console.log('Email sent successfully via Gmail');
    } else {
      console.log('Preview URL:', nodemailer.getTestMessageUrl(info));
    }
    return true;
  } catch (error) {
    console.error('Error sending OTP email:', error);
    return false;
  }
};

// MFA database operations
const createMFATables = async (supabase) => {
  // Create user_mfa_factors table if it doesn't exist
  const { error: factorsError } = await supabase.rpc('create_mfa_tables', {});

  if (factorsError && !factorsError.message.includes('already exists')) {
    console.error('Error creating MFA tables:', factorsError);
  }

  // Note: You'll need to create this RPC function in Supabase:
  /*
  CREATE OR REPLACE FUNCTION create_mfa_tables()
  RETURNS void AS $$
  BEGIN
    CREATE TABLE IF NOT EXISTS user_mfa_factors (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
      factor_type TEXT NOT NULL DEFAULT 'email',
      email TEXT NOT NULL,
      enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      enabled BOOLEAN DEFAULT true
    );

    CREATE TABLE IF NOT EXISTS user_otp_codes (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
      otp_hash TEXT NOT NULL,
      expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
      used BOOLEAN DEFAULT false,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    -- Create indexes
    CREATE INDEX IF NOT EXISTS idx_user_mfa_factors_user_id ON user_mfa_factors(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_otp_codes_user_id ON user_otp_codes(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_otp_codes_expires_at ON user_otp_codes(expires_at);
  END;
  $$ LANGUAGE plpgsql SECURITY DEFINER;
  */
};

// Enroll user for MFA
const enrollUserForMFA = async (supabase, userId, email) => {
  const { data, error } = await supabase
    .from('user_mfa_factors')
    .insert({
      user_id: userId,
      factor_type: 'email',
      email: email,
      enabled: true
    })
    .select()
    .single();

  if (error) {
    console.error('Error enrolling user for MFA:', error);
    return { success: false, error: error.message };
  }

  return { success: true, data };
};

// Check if user is enrolled for MFA
const isUserEnrolledForMFA = async (supabase, userId) => {
  const { data, error } = await supabase
    .from('user_mfa_factors')
    .select('id, email, enabled')
    .eq('user_id', userId)
    .eq('enabled', true)
    .single();

  if (error && error.code !== 'PGRST116') { // PGRST116 = no rows returned
    console.error('Error checking MFA enrollment:', error);
    return { enrolled: false, error: error.message };
  }

  return { enrolled: !!data, email: data?.email };
};

// Create OTP challenge
const createOTPChallenge = async (supabase, userId) => {
  const otp = generateOTP();
  const otpHash = hashOTP(otp);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  // Get user's email
  const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
  if (userError || !userData?.user?.email) {
    return { success: false, error: 'User not found or no email' };
  }

  const email = userData.user.email;

  // Store OTP in database
  const { error: insertError } = await supabase
    .from('user_otp_codes')
    .insert({
      user_id: userId,
      otp_hash: otpHash,
      expires_at: expiresAt
    });

  if (insertError) {
    console.error('Error storing OTP:', insertError);
    return { success: false, error: insertError.message };
  }

  // Send OTP email
  const emailSent = await sendOTPEmail(email, otp);
  if (!emailSent) {
    return { success: false, error: 'Failed to send OTP email' };
  }

  return { success: true, challengeId: otpHash.substring(0, 8) }; // Return partial hash as challenge ID
};

// Verify OTP
const verifyOTP = async (supabase, userId, otp) => {
  const otpHash = hashOTP(otp);

  // Find valid OTP
  const { data: otpData, error: otpError } = await supabase
    .from('user_otp_codes')
    .select('id')
    .eq('user_id', userId)
    .eq('otp_hash', otpHash)
    .eq('used', false)
    .gt('expires_at', new Date().toISOString())
    .single();

  if (otpError || !otpData) {
    return { success: false, error: 'Invalid or expired OTP' };
  }

  // Mark OTP as used
  const { error: updateError } = await supabase
    .from('user_otp_codes')
    .update({ used: true })
    .eq('id', otpData.id);

  if (updateError) {
    console.error('Error marking OTP as used:', updateError);
  }

  return { success: true };
};

// Clean up expired OTPs (call this periodically)
const cleanupExpiredOTPs = async (supabase) => {
  const { error } = await supabase
    .from('user_otp_codes')
    .delete()
    .lt('expires_at', new Date().toISOString());

  if (error) {
    console.error('Error cleaning up expired OTPs:', error);
  }
};

// Send registration OTP email
const sendRegistrationOTPEmail = async (email, otp) => {
  const transporter = createTransporter();

  const mailOptions = {
    from: process.env.GMAIL_USER || 'test@ethereal.email',
    to: email,
    subject: 'SoundSphere - Email Verification Code',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #6c5ce7;">SoundSphere Email Verification</h2>
        <p>Thank you for registering with SoundSphere! Please verify your email address with the code below:</p>
        <div style="background-color: #f8f9fa; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: bold; color: #6c5ce7; letter-spacing: 4px;">${otp}</span>
        </div>
        <p>This code will expire in 10 minutes.</p>
        <p>If you didn't request this verification, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #dee2e6; margin: 20px 0;">
        <p style="color: #6c757d; font-size: 12px;">SoundSphere - Secure Audio Platform</p>
      </div>
    `
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`Registration OTP email sent to ${email} with code: ${otp}`);
    if (process.env.GMAIL_USER) {
      console.log('Email sent successfully via Gmail');
    } else {
      console.log('Preview URL:', nodemailer.getTestMessageUrl(info));
    }
    return true;
  } catch (error) {
    console.error('Error sending registration OTP email:', error);
    return false;
  }
};

// Send registration OTP
const sendRegistrationOTP = async (supabase, email) => {
  const otp = generateOTP(); // Generate random 6-digit OTP
  const otpHash = hashOTP(otp);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  // First, delete any existing unused OTPs for this email
  await supabase
    .from('registration_otps')
    .delete()
    .eq('email', email)
    .eq('used', false);

  // Store OTP in database
  const { error: insertError } = await supabase
    .from('registration_otps')
    .insert({
      email: email,
      otp_hash: otpHash,
      expires_at: expiresAt
    });

  if (insertError) {
    console.error('Error storing registration OTP:', insertError);
    return { success: false, error: insertError.message };
  }

  // Send OTP email
  const emailSent = await sendRegistrationOTPEmail(email, otp);
  if (!emailSent) {
    return { success: false, error: 'Failed to send OTP email' };
  }

  return { success: true };
};

// Verify registration OTP
const verifyRegistrationOTP = async (supabase, email, otp) => {
  const otpHash = hashOTP(otp);

  // Find valid OTP
  const { data: otpData, error: otpError } = await supabase
    .from('registration_otps')
    .select('id')
    .eq('email', email)
    .eq('otp_hash', otpHash)
    .eq('used', false)
    .gt('expires_at', new Date().toISOString())
    .single();

  if (otpError || !otpData) {
    return { success: false, error: 'Invalid or expired OTP' };
  }

  // Mark OTP as used
  const { error: updateError } = await supabase
    .from('registration_otps')
    .update({ used: true })
    .eq('id', otpData.id);

  if (updateError) {
    console.error('Error marking registration OTP as used:', updateError);
  }

  return { success: true };
};

module.exports = {
  createMFATables,
  enrollUserForMFA,
  isUserEnrolledForMFA,
  createOTPChallenge,
  verifyOTP,
  cleanupExpiredOTPs,
  sendRegistrationOTP,
  verifyRegistrationOTP
};
