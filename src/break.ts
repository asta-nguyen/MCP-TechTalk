// Demo C · Break: start the server the way a careless host would, without passing KB_TENANT.
// Even if your shell has KB_TENANT set, the stdio client does not forward it, so the server
// refuses to start. No tenant, no server: it fails closed.
import { connect } from "./connect.js";

console.log(`Your shell has KB_TENANT=${process.env.KB_TENANT ?? "(unset)"}, but the host passes no env to the server.\n`);
try {
  const client = await connect({});
  console.log("Connected. This should not happen.");
  await client.close();
  process.exit(1);
} catch (err) {
  console.log(`Connection failed as expected:\n  ${(err as Error).message}`);
}
