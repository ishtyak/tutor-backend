const jwt = require('jsonwebtoken');

const STUDENT_JWT_SECRET = process.env.STUDENT_JWT_SECRET || 'student_super_secret_key_2026';

module.exports = function requireStudentAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  const token = auth.slice(7);
  try {
    req.student = jwt.verify(token, STUDENT_JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};
