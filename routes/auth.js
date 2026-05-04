const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');

/**
 * POST /api/auth/login
 * Body: { username, password }
 * Returns: { success, token }
 */
router.post('/login', (req, res) => {
  const { username, password } = req.body;

  if (
    !username ||
    !password ||
    username !== process.env.ADMIN_USERNAME ||
    password !== process.env.ADMIN_PASSWORD
  ) {
    return res
      .status(401)
      .json({ success: false, message: 'Invalid username or password.' });
  }

  const token = jwt.sign(
    { username, role: 'admin' },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );

  res.json({ success: true, token });
});

/**
 * POST /api/auth/verify
 * Header: Authorization: Bearer <token>
 * Returns: { success, valid }
 */
router.post('/verify', (req, res) => {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, valid: false });
  }
  const token = auth.slice(7);
  try {
    jwt.verify(token, process.env.JWT_SECRET);
    res.json({ success: true, valid: true });
  } catch {
    res.status(401).json({ success: false, valid: false });
  }
});

module.exports = router;
