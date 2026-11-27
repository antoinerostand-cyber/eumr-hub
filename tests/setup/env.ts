import { configureTestEnv } from "./testdb";

// every test file talks to eumr_test, never to the development database
configureTestEnv();
