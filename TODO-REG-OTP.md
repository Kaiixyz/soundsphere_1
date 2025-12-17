# Registration OTP Verification - TODO List

## Step 1: Update Database Schema

- [x] Add registration_otps table to database-mfa-setup.sql

## Step 2: Add Server-Side Registration OTP Functions

- [x] Add registration OTP functions to server/mfa.js (sendRegistrationOTP, verifyRegistrationOTP)

## Step 3: Add Server Endpoints

- [x] Add POST /auth/register/send-otp endpoint in server/index.js
- [x] Add POST /auth/register/verify-otp endpoint in server/index.js

## Step 4: Update Client-Side Registration Flow

- [x] Modify register.html to include OTP verification step
- [x] Update form submission logic to handle OTP sending and verification
- [x] Add OTP input field and UI for the verification step

## Step 5: Testing and Configuration

- [x] Test OTP email sending for registration
- [x] Test complete registration flow with OTP verification
- [x] Ensure Gmail credentials are set in .env
- [ ] Update documentation if needed
