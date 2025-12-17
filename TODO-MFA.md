# MFA Integration with Gmail OTP - TODO List

## Step 1: Add Email Sending Dependency

- [x] Add nodemailer to server/package.json
- [x] Install dependencies

## Step 2: Create Database Schema for MFA

- [x] Create MFA enrollment table in Supabase (user_mfa_factors)
- [x] Add OTP codes table for temporary storage

## Step 3: Add Server-Side MFA Endpoints

- [x] POST /auth/mfa/enroll - Enroll user for email MFA
- [x] POST /auth/mfa/challenge - Generate and send OTP email
- [x] POST /auth/mfa/verify - Verify OTP code
- [x] Add email sending utility function

## Step 4: Update Client-Side Auth Flow

- [x] Modify SignIn.html MFA flow for email OTP
- [x] Update OTP modal to show email instructions
- [x] Handle MFA challenge creation and verification

## Step 5: Add MFA Setup in Registration/Account

- [ ] Add MFA enrollment option in register.html
- [ ] Add MFA management in account settings

## Step 6: Configuration and Testing

- [x] Set up Gmail SMTP credentials in .env
- [ ] Test email sending functionality
- [ ] Test complete MFA enrollment and verification flow
- [ ] Update documentation

## Notes

- Use Gmail SMTP for sending OTP emails
- OTP codes should expire after 5-10 minutes
- Store hashed OTP codes in database for security
- Rate limit OTP requests per user
