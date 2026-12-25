// Android can start the app with no UI to run the background bell refresh, and
// expo-router only loads route files, where this task used to be imported,
// when it renders. Importing it here defines the task in every launch.
import './src/bell-refresh-task';
import 'expo-router/entry';
