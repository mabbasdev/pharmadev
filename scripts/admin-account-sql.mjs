import { stdin, stdout, stderr } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { hashPassword } from "better-auth/crypto";

const email = process.env.PHARMADEV_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160 || !stdin.isTTY) {
  stderr.write("Set PHARMADEV_ADMIN_EMAIL and run this script in an interactive terminal.\n");
  process.exit(1);
}

let hide = false;
const output = new Writable({
  write(chunk, _, done) {
    if (!hide) stderr.write(chunk);
    done();
  },
});
const terminal = createInterface({ input: stdin, output, terminal: true });
try {
  const name = (await terminal.question("Administrator name: ")).trim();
  stderr.write("Administrator password (12–128 characters, hidden): ");
  hide = true;
  const password = await terminal.question("");
  hide = false;
  stderr.write("\n");
  if (!name || name.length > 160 || password.length < 12 || password.length > 128) {
    stderr.write("Enter a name and a password of 12–128 characters.\n");
    process.exitCode = 1;
  } else {
    const hash = await hashPassword(password);
    const sql = (value) => `convert_from(decode('${Buffer.from(value).toString("hex")}','hex'),'UTF8')`;
    stdout.write(`SELECT pharmadev_set_login(\n  ${sql(email)},\n  ${sql(name)},\n  '${hash}',\n  'admin'\n);\n`);
  }
} finally {
  terminal.close();
}
