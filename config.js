// Jote Pap configuration.
//
// To sync across devices with Google sign-in, paste your Firebase web app
// config below (Firebase console > Project settings > Your apps > Web app).
// The values are public identifiers, not secrets: your data is protected by
// the Firestore rules in firestore.rules.
//
// Leave `firebase` as null and the app runs on this device only (localStorage).
window.JOTE_CONFIG = {
  firebase: null,
  // firebase: {
  //   apiKey: "...",
  //   authDomain: "your-project.firebaseapp.com",
  //   projectId: "your-project",
  //   storageBucket: "your-project.appspot.com",
  //   messagingSenderId: "...",
  //   appId: "..."
  // },
};
