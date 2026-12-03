// Run once: node hash-password.js
// Converts plain-text passwords in the Spring backend's SQLite tables to bcrypt hashes.
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const db = new Database(path.join(__dirname, 'emergency-app.db'));

const tableExists = (name) =>
  db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?"
  ).get(name) !== undefined;

let changed = 0;

const hashTablePasswords = (tableName) => {
  if (!tableExists(tableName)) {
    console.log(`Skipped ${tableName}: table does not exist.`);
    return;
  }

  const users = db.prepare(`SELECT id, password_hash FROM ${tableName}`).all();
  const update = db.prepare(
    `UPDATE ${tableName} SET password_hash = ? WHERE id = ?`
  );

  for (const user of users) {
    if (!user.password_hash || user.password_hash.startsWith('$2')) continue;

    update.run(bcrypt.hashSync(user.password_hash, 10), user.id);
    changed++;
  }
};

const transaction = db.transaction(() => {
  hashTablePasswords('responders');
  hashTablePasswords('admin_users');
});

transaction();
db.close();

console.log(`Hashed ${changed} password(s).`);
