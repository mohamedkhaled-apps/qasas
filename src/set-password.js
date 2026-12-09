'use strict';
// Usage: node src/set-password.js <phone> <new-password>
// Changes a user's password in the existing database (no reseed, data untouched).
const { get, run } = require('./db');
const { hashPassword } = require('./auth');

const fs = require('fs');
const args = process.argv.slice(2);
const phone = args[0];
const fileIdx = args.indexOf('--password-file');
const password = fileIdx > -1 ? fs.readFileSync(args[fileIdx + 1], 'utf8').trim() : args[1];
if (!phone || !password) {
  console.error('الاستخدام: node src/set-password.js <رقم الموبايل> <الباسورد> | --password-file <path>');
  process.exit(1);
}
if (password.length < 10) {
  console.error('الباسورد لازم 10 حروف على الأقل');
  process.exit(1);
}
const user = get('SELECT id, name, role FROM users WHERE phone = ?', [phone]);
if (!user) {
  console.error('مفيش مستخدم بالرقم ده');
  process.exit(1);
}
run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(password), user.id]);
// invalidate existing sessions for that user
run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
console.log(`تم تحديث باسورد ${user.name} (${user.role}) وتسجيل خروج كل الجلسات القديمة.`);
