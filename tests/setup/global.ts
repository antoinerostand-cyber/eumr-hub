import { prepareTestDb } from "./testdb";

export default async function globalSetup() {
  await prepareTestDb();
}
