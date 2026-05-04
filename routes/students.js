const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const requireStudentAuth = require('../middleware/studentAuth');

const router = express.Router();
const STUDENT_JWT_SECRET = process.env.STUDENT_JWT_SECRET || 'student_super_secret_key_2026';

function signToken(student) {
  return jwt.sign(
    { id: student.id, email: student.email, name: student.name },
    STUDENT_JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function safeStudent(s) {
  return {
    id: s.id,
    name: s.name,
    email: s.email,
    class_level: s.class_level,
    query_count: s.query_count,
    query_limit: s.query_limit,
    plan_id: s.plan_id,
    created_at: s.created_at,
  };
}

// POST /api/students/register
router.post('/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ success: false, message: 'Name, email and password are required.' });
  }
  // Basic email validation
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: 'Invalid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
  }
  try {
    const [existing] = await pool.query('SELECT id FROM students WHERE email = ?', [email.trim().toLowerCase()]);
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'Email is already registered.' });
    }
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      'INSERT INTO students (name, email, password_hash) VALUES (?, ?, ?)',
      [name.trim(), email.trim().toLowerCase(), hash]
    );
    const student = { id: result.insertId, name: name.trim(), email: email.trim().toLowerCase(), class_level: null, query_count: 0, query_limit: 10, plan_id: null };
    const token = signToken(student);
    res.status(201).json({ success: true, token, student: safeStudent(student) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
});

// POST /api/students/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email?.trim() || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required.' });
  }
  try {
    const [rows] = await pool.query('SELECT * FROM students WHERE email = ?', [email.trim().toLowerCase()]);
    if (!rows.length) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    const student = rows[0];
    if (!student.password_hash) {
      return res.status(401).json({ success: false, message: 'Please use Google to sign in.' });
    }
    const valid = await bcrypt.compare(password, student.password_hash);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    const token = signToken(student);
    res.json({ success: true, token, student: safeStudent(student) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'Server error. Please try again.' });
  }
});

// GET /api/students/me
router.get('/me', requireStudentAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, class_level, query_count, query_limit, plan_id, created_at FROM students WHERE id = ?',
      [req.student.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Student not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// PUT /api/students/me — update name, class_level
router.put('/me', requireStudentAuth, async (req, res) => {
  const { name, class_level } = req.body;
  try {
    await pool.query(
      'UPDATE students SET name = COALESCE(?, name), class_level = COALESCE(?, class_level), updated_at = NOW() WHERE id = ?',
      [name?.trim() || null, class_level || null, req.student.id]
    );
    const [rows] = await pool.query(
      'SELECT id, name, email, class_level, query_count, query_limit, plan_id, created_at FROM students WHERE id = ?',
      [req.student.id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

module.exports = router;
