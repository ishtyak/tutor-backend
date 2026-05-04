const express = require('express');
const path = require('path');
const fs = require('fs');
const { pool } = require('../config/db');
const upload = require('../middleware/upload');

const router = express.Router();

// GET /api/student-pdfs — list all PDFs uploaded by the logged-in student
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, title, original_name, file_size, filename, created_at FROM student_pdfs WHERE student_id = ? ORDER BY created_at DESC',
      [req.student.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// POST /api/student-pdfs — upload a new PDF
router.post('/', upload.single('pdf'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'PDF file is required.' });
  }
  const { title } = req.body;
  if (!title || !title.trim()) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ success: false, message: 'PDF title is required.' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO student_pdfs (student_id, title, filename, original_name, file_size) VALUES (?, ?, ?, ?, ?)',
      [req.student.id, title.trim(), req.file.filename, req.file.originalname, req.file.size]
    );
    const [rows] = await pool.query(
      'SELECT id, title, original_name, file_size, filename, created_at FROM student_pdfs WHERE id = ?',
      [result.insertId]
    );
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    fs.unlink(req.file.path, () => {});
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// DELETE /api/student-pdfs/:id — delete own PDF
router.delete('/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM student_pdfs WHERE id = ? AND student_id = ?',
      [req.params.id, req.student.id]
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'PDF not found.' });
    }
    const uploadDir = path.join(__dirname, '..', process.env.UPLOAD_DIR || 'uploads');
    const filePath = path.join(uploadDir, rows[0].filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    await pool.query('DELETE FROM student_pdfs WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'PDF deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

module.exports = router;
