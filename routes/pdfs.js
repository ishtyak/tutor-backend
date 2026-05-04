const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { pool } = require('../config/db');
const upload = require('../middleware/upload');

// GET all PDFs
router.get('/', async (_req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT p.*, c.name AS class_name
      FROM pdfs p
      LEFT JOIN classes c ON p.class_id = c.id
      ORDER BY p.created_at DESC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST upload PDF
router.post('/', upload.single('pdf'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'PDF file is required.' });
  }
  const { title, class_id } = req.body;
  if (!title || !title.trim()) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ success: false, message: 'PDF title is required.' });
  }
  try {
    const [result] = await pool.execute(
      'INSERT INTO pdfs (title, filename, original_name, file_size, class_id) VALUES (?, ?, ?, ?, ?)',
      [
        title.trim(),
        req.file.filename,
        req.file.originalname,
        req.file.size,
        class_id ? parseInt(class_id) : null,
      ]
    );
    const [rows] = await pool.execute(
      `SELECT p.*, c.name AS class_name FROM pdfs p LEFT JOIN classes c ON p.class_id = c.id WHERE p.id = ?`,
      [result.insertId]
    );
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    fs.unlink(req.file.path, () => {});
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE PDF
router.delete('/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM pdfs WHERE id = ?', [
      req.params.id,
    ]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'PDF not found.' });
    }
    const uploadDir = path.join(__dirname, '..', process.env.UPLOAD_DIR || 'uploads');
    const filePath = path.join(uploadDir, rows[0].filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    await pool.execute('DELETE FROM pdfs WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'PDF deleted.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
