# SehatSlot Android launch review

SehatSlot serves multiple independent hospitals and clinics across Karachi. Public directory pins do not imply affiliation, verified availability, or acceptance of bookings.

## Pending owner information

- Public support email — pending
- Developer or legal entity name — pending
- Approved privacy policy URL — pending
- Privacy and retention contact for patient and doctor requests — pending

Do not copy pending values into public listings.

## Before public distribution

- Confirm the legal entity, permissions to list doctors, and who is responsible for medical records, correction, retention and deletion requests at each facility.
- Publish an accurate privacy policy, link it in the app and Play Console, and test account deletion requests from inside the app and via a public web URL. Include the retention exceptions that actually apply.
- Complete the health apps declaration, Data safety, content rating, reviewer access, and any required testing track. Review subscriptions and provider payments against the current Play payments policy.
- Confirm the target API in Play Console and run the pre-launch report. Verify the signing identity and protect the upload key outside Git. QA debug builds use a different certificate from Play distribution.
- Run fresh installation and upgrade testing with Google Play internal testing before inviting doctors. Test verification email delivery, founder approval, schedules, profile editing, notifications, QR scanning, connectivity loss, restart, refunds and hospital transfer using controlled accounts.
- Confirm the public map data date and review clinic locations with each partner before offering appointments. Update the directory periodically and validate the tile provider for expected traffic.

## Distribution channels

Use Gradle 8.14.3, JDK 17 and SDK 36 for the release build. Run `gradle testDebugUnitTest lintRelease bundleRelease` from `mobile-native`. The release bundle is unsigned unless an external signing pipeline signs it. Keep it out of the public APK feed. The debug build supports optional GitHub updates. The Play release links to Google Play and omits the APK installer permission.

See [Health declaration](https://support.google.com/googleplay/android-developer/answer/14738291), [account deletion](https://support.google.com/googleplay/android-developer/answer/13327111), [user data](https://support.google.com/googleplay/android-developer/answer/10144311), [target API](https://support.google.com/googleplay/android-developer/answer/16561298), [map tiles](https://operations.osmfoundation.org/policies/tiles/).
