const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

const router = express.Router();

// GET /api/admin/students — list all students with stats
router.get('/', async (req, res) => {
  const search = req.query.search?.trim() || '';
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  try {
    const searchParam = search ? `%${search}%` : null;
    const whereClause = searchParam ? 'WHERE s.name LIKE ? OR s.email LIKE ?' : '';
    const params = searchParam ? [searchParam, searchParam] : [];

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM students s ${whereClause}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT
         s.id, s.name, s.email, s.class_level, s.is_active,
         s.query_count, s.query_limit, s.plan_id, s.created_at, s.updated_at,
         sp.name AS plan_name,
         (SELECT COUNT(*) FROM chat_sessions cs WHERE cs.student_id = s.id) AS total_sessions,
         (SELECT COUNT(*) FROM chat_messages cm
           JOIN chat_sessions cs2 ON cm.session_id = cs2.id
           WHERE cs2.student_id = s.id) AS total_messages
       FROM students s
       LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
       ${whereClause}
       ORDER BY s.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      data: rows,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error('Admin students list error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// GET /api/admin/students/:id — get single student detail
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         s.id, s.name, s.email, s.class_level, s.is_active,
         s.query_count, s.query_limit, s.plan_id, s.created_at, s.updated_at,
         sp.name AS plan_name,
         (SELECT COUNT(*) FROM chat_sessions cs WHERE cs.student_id = s.id) AS total_sessions,
         (SELECT COUNT(*) FROM chat_messages cm
           JOIN chat_sessions cs2 ON cm.session_id = cs2.id
           WHERE cs2.student_id = s.id) AS total_messages,
         (SELECT COUNT(*) FROM student_pdfs sp2 WHERE sp2.student_id = s.id) AS total_pdfs
       FROM students s
       LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
       WHERE s.id = ?`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Student not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('Admin student get error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// PUT /api/admin/students/:id — update student
router.put('/:id', async (req, res) => {
  const { name, class_level, query_limit, plan_id, is_active, password } = req.body;

  try {
    const [existing] = await pool.query('SELECT id FROM students WHERE id = ?', [req.params.id]);
    if (!existing.length) return res.status(404).json({ success: false, message: 'Student not found.' });

    const fields = [];
    const values = [];

    if (name !== undefined) { fields.push('name = ?'); values.push(name.trim()); }
    if (class_level !== undefined) { fields.push('class_level = ?'); values.push(class_level || null); }
    if (query_limit !== undefined) { fields.push('query_limit = ?'); values.push(parseInt(query_limit)); }
    if (plan_id !== undefined) { fields.push('plan_id = ?'); values.push(plan_id || null); }
    if (is_active !== undefined) { fields.push('is_active = ?'); values.push(is_active ? 1 : 0); }
    if (password) {
      const hash = await bcrypt.hash(password, 10);
      fields.push('password_hash = ?');
      values.push(hash);
    }

    if (!fields.length) return res.status(400).json({ success: false, message: 'No fields to update.' });

    fields.push('updated_at = NOW()');
    values.push(req.params.id);

    await pool.query(`UPDATE students SET ${fields.join(', ')} WHERE id = ?`, values);

    const [rows] = await pool.query(
      `SELECT s.id, s.name, s.email, s.class_level, s.is_active, s.query_count,
              s.query_limit, s.plan_id, s.created_at, s.updated_at, sp.name AS plan_name
       FROM students s
       LEFT JOIN subscription_plans sp ON s.plan_id = sp.id
       WHERE s.id = ?`,
      [req.params.id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('Admin student update error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// DELETE /api/admin/students/:id — delete student and all their data (cascades)
router.delete('/:id', async (req, res) => {
  try {
    const [existing] = await pool.query('SELECT id, name FROM students WHERE id = ?', [req.params.id]);
    if (!existing.length) return res.status(404).json({ success: false, message: 'Student not found.' });

    await pool.query('DELETE FROM students WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: `Student "${existing[0].name}" deleted.` });
  } catch (err) {
    console.error('Admin student delete error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// POST /api/admin/students/:id/reset-queries — reset query count
router.post('/:id/reset-queries', async (req, res) => {
  try {
    await pool.query('UPDATE students SET query_count = 0, updated_at = NOW() WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Query count reset.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

module.exports = router;
