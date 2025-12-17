-- MFA Database Setup for SoundSphere
-- Run these commands in your Supabase SQL Editor

-- Create user_mfa_factors table
CREATE TABLE IF NOT EXISTS user_mfa_factors (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  factor_type TEXT NOT NULL DEFAULT 'email',
  email TEXT NOT NULL,
  enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  enabled BOOLEAN DEFAULT true
);

-- Create user_otp_codes table
CREATE TABLE IF NOT EXISTS user_otp_codes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  used BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create registration_otps table for pre-registration OTP verification
CREATE TABLE IF NOT EXISTS registration_otps (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  used BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_user_mfa_factors_user_id ON user_mfa_factors(user_id);
CREATE INDEX IF NOT EXISTS idx_user_otp_codes_user_id ON user_otp_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_user_otp_codes_expires_at ON user_otp_codes(expires_at);
DROP INDEX IF EXISTS idx_registration_otps_email;
CREATE INDEX IF NOT EXISTS idx_registration_otps_email_used ON registration_otps(email, used);
CREATE INDEX IF NOT EXISTS idx_registration_otps_expires_at ON registration_otps(expires_at);

-- Drop the unique constraint on email if it exists
ALTER TABLE registration_otps DROP CONSTRAINT IF EXISTS registration_otps_email_key;

-- Create RPC function to initialize MFA tables (used by the server)
CREATE OR REPLACE FUNCTION create_mfa_tables()
RETURNS void AS $$
BEGIN
  -- Tables are already created above, this function just ensures they exist
  -- You can add any additional initialization logic here if needed
  NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Enable Row Level Security (RLS) on the tables
ALTER TABLE user_mfa_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_otp_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE registration_otps ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for user_mfa_factors
DROP POLICY IF EXISTS "Users can view their own MFA factors" ON user_mfa_factors;
CREATE POLICY "Users can view their own MFA factors" ON user_mfa_factors
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own MFA factors" ON user_mfa_factors;
CREATE POLICY "Users can insert their own MFA factors" ON user_mfa_factors
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own MFA factors" ON user_mfa_factors;
CREATE POLICY "Users can update their own MFA factors" ON user_mfa_factors
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own MFA factors" ON user_mfa_factors;
CREATE POLICY "Users can delete their own MFA factors" ON user_mfa_factors
  FOR DELETE USING (auth.uid() = user_id);

-- Create RLS policies for user_otp_codes
DROP POLICY IF EXISTS "Users can view their own OTP codes" ON user_otp_codes;
CREATE POLICY "Users can view their own OTP codes" ON user_otp_codes
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own OTP codes" ON user_otp_codes;
CREATE POLICY "Users can insert their own OTP codes" ON user_otp_codes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Create RLS policies for registration_otps (server-managed only)
-- Allow service role to manage registration OTPs
DROP POLICY IF EXISTS "Service role can manage registration OTPs" ON registration_otps;
CREATE POLICY "Service role can manage registration OTPs" ON registration_otps
  FOR ALL USING (auth.role() = 'service_role');

-- Alternative: Disable RLS for registration_otps table since it's server-managed
ALTER TABLE registration_otps DISABLE ROW LEVEL SECURITY;

-- Note: OTP codes should only be manageable by the server, not directly by users
-- The server uses service role key to manage OTP codes
