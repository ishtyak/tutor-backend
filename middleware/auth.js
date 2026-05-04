const jwt = require('jsonwebtoken');

/**
 * Middleware to verify JWT on protected routes.
 * Expects: Authorization: Bearer <token>
 */
function requireAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorised. Please log in.' });
  }
  const token = auth.slice(7);
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.admin = payload;
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Token invalid or expired. Please log in again.' });
  }
}

module.exports = requireAuth;
