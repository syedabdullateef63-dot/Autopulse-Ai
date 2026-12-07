# Login, profile management and per-user vehicles

## Plan
- [x] Secure password hashing (salted scrypt); old SHA-256 accounts upgrade on first login
- [x] Cookie sessions (HttpOnly, 7 days), logout, session check
- [x] Register / login / logout API with validation and login throttling
- [x] Profile API: view, edit name + phone, change password (signs out other devices)
- [x] Every /api route except register/login requires login
- [x] Each user sees and changes only their own vehicles, services, symptoms, reminders
- [x] Login/register screen, header user menu, My Profile page
- [x] Vehicles saved before login existed are adopted by the first account that logs in

## Verification (done)
- API: 401 when logged out, weak password rejected, duplicate email 409, user B gets 404 on user A's
  vehicle/services/reminders, password change, logout invalidates cookie, 11th bad login gets 429
- Browser (Playwright): register, bad login, mismatch password, add vehicle through the form,
  profile edit, password change, logout/login, second user sees nothing, no JS errors
- Layout checked on desktop (1280x800) and phone (390x760)

## Notes
- Old test_*.js scripts call the API without logging in and will now receive 401.
- Passwords reset: no email system, so there is no "forgot password" yet.
