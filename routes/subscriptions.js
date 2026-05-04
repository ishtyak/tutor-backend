const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');

// GET all subscription plans
router.get('/', async (_req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM subscription_plans ORDER BY price ASC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET single plan
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM subscription_plans WHERE id = ?',
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Plan not found.' });
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST create plan
router.post('/', async (req, res) => {
  const { name, price, duration_days, features, is_active } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Plan name is required.' });
  }
  if (price === undefined || isNaN(parseFloat(price))) {
    return res.status(400).json({ success: false, message: 'Valid price is required.' });
  }
  if (!duration_days || isNaN(parseInt(duration_days))) {
    return res
      .status(400)
      .json({ success: false, message: 'Valid duration in days is required.' });
  }
  try {
    const [result] = await pool.execute(
      'INSERT INTO subscription_plans (name, price, duration_days, features, is_active) VALUES (?, ?, ?, ?, ?)',
      [
        name.trim(),
        parseFloat(price),
        parseInt(duration_days),
        features || null,
        is_active !== undefined ? (is_active ? 1 : 0) : 1,
      ]
    );
    const [rows] = await pool.execute(
      'SELECT * FROM subscription_plans WHERE id = ?',
      [result.insertId]
    );
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT update plan
router.put('/:id', async (req, res) => {
  const { name, price, duration_days, features, is_active } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Plan name is required.' });
  }
  if (price === undefined || isNaN(parseFloat(price))) {
    return res.status(400).json({ success: false, message: 'Valid price is required.' });
  }
  if (!duration_days || isNaN(parseInt(duration_days))) {
    return res
      .status(400)
      .json({ success: false, message: 'Valid duration in days is required.' });
  }
  try {
    const [result] = await pool.execute(
      'UPDATE subscription_plans SET name = ?, price = ?, duration_days = ?, features = ?, is_active = ? WHERE id = ?',
      [
        name.trim(),
        parseFloat(price),
        parseInt(duration_days),
        features || null,
        is_active !== undefined ? (is_active ? 1 : 0) : 1,
        req.params.id,
      ]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Plan not found.' });
    }
    const [rows] = await pool.execute(
      'SELECT * FROM subscription_plans WHERE id = ?',
      [req.params.id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE plan
router.delete('/:id', async (req, res) => {
  try {
    const [result] = await pool.execute(
      'DELETE FROM subscription_plans WHERE id = ?',
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Plan not found.' });
    }
    res.json({ success: true, message: 'Plan deleted.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
