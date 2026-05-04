const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');

// GET all classes
router.get('/', async (_req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM classes ORDER BY created_at DESC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET single class
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM classes WHERE id = ?', [
      req.params.id,
    ]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST create class
router.post('/', async (req, res) => {
  const { name, description } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Class name is required.' });
  }
  try {
    const [result] = await pool.execute(
      'INSERT INTO classes (name, description) VALUES (?, ?)',
      [name.trim(), description || null]
    );
    const [rows] = await pool.execute('SELECT * FROM classes WHERE id = ?', [
      result.insertId,
    ]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT update class
router.put('/:id', async (req, res) => {
  const { name, description } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Class name is required.' });
  }
  try {
    const [result] = await pool.execute(
      'UPDATE classes SET name = ?, description = ? WHERE id = ?',
      [name.trim(), description || null, req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }
    const [rows] = await pool.execute('SELECT * FROM classes WHERE id = ?', [
      req.params.id,
    ]);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE class
router.delete('/:id', async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM classes WHERE id = ?', [
      req.params.id,
    ]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }
    res.json({ success: true, message: 'Class deleted.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
