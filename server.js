require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDB } = require('./config/db');

const classesRouter = require('./routes/classes');
const pdfsRouter = require('./routes/pdfs');
const subscriptionsRouter = require('./routes/subscriptions');
const authRouter = require('./routes/auth');
const studentsRouter = require('./routes/students');
const adminStudentsRouter = require('./routes/adminStudents');
const chatRouter = require('./routes/chat');
const studentPdfsRouter = require('./routes/studentPdfs');
const requireAuth = require('./middleware/auth');
const requireStudentAuth = require('./middleware/studentAuth');

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware
const allowedOrigins = [
  ...(process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map(o => o.trim()),
  'http://192.168.1.11:3000',
];

app.use(
  cors({
    origin(origin, cb) {
      // allow requests with no origin (curl, Postman, mobile apps)
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin)) return cb(null, true);
      // allow any origin on the same LAN (192.168.x.x / 10.x.x.x) during dev
      if (/^https?:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01]))\d+\.\d+(:\d+)?$/.test(origin)) {
        return cb(null, true);
      }
      cb(new Error(`CORS: origin ${origin} not allowed`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Serve uploaded PDFs statically
app.use(
  '/uploads',
  express.static(path.join(__dirname, process.env.UPLOAD_DIR || 'uploads'))
);

// ─── Public routes ─────────────────────────────────────────────────────────
// Admin auth (public)
app.use('/api/auth', authRouter);

// Student auth — register & login are public; /me & /me PUT are protected inside the router
app.use('/api/students', studentsRouter);

// Health check (public)
app.get('/api/health', (_req, res) =>
  res.json({ success: true, message: 'API is running.' })
);

// Public: list classes (students need this for onboarding/context)
app.get('/api/public/classes', async (_req, res) => {
  const { pool } = require('./config/db');
  try {
    const [rows] = await pool.query('SELECT id, name FROM classes ORDER BY name ASC');
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Public: list active subscription plans
app.get('/api/public/plans', async (_req, res) => {
  const { pool } = require('./config/db');
  try {
    const [rows] = await pool.query('SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY price ASC');
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── Student chat routes (student JWT protected) ────────────────────────────
app.use('/api/chat', requireStudentAuth, chatRouter);

// ─── Student PDF routes (student JWT protected) ─────────────────────────────
app.use('/api/student-pdfs', requireStudentAuth, studentPdfsRouter);

// ─── Admin routes (admin JWT protected) ────────────────────────────────────
app.use('/api', requireAuth);

app.use('/api/classes', classesRouter);
app.use('/api/pdfs', pdfsRouter);
app.use('/api/subscriptions', subscriptionsRouter);
app.use('/api/admin/students', adminStudentsRouter);

// Stats endpoint for admin dashboard (protected)
app.get('/api/stats', async (_req, res) => {
  const { pool } = require('./config/db');
  try {
    const [[{ total_classes }]] = await pool.execute(
      'SELECT COUNT(*) AS total_classes FROM classes'
    );
    const [[{ total_pdfs }]] = await pool.execute(
      'SELECT COUNT(*) AS total_pdfs FROM pdfs'
    );
    const [[{ total_plans }]] = await pool.execute(
      'SELECT COUNT(*) AS total_plans FROM subscription_plans'
    );
    const [[{ active_plans }]] = await pool.execute(
      'SELECT COUNT(*) AS active_plans FROM subscription_plans WHERE is_active = 1'
    );
    const [[{ total_students }]] = await pool.execute(
      'SELECT COUNT(*) AS total_students FROM students'
    );
    res.json({
      success: true,
      data: { total_classes, total_pdfs, total_plans, active_plans, total_students },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 404 handler
app.use((_req, res) =>
  res.status(404).json({ success: false, message: 'Route not found.' })
);

// Global error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ success: false, message: err.message || 'Internal server error.' });
});

// Start server after DB init
initDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Tutor backend running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialise database:', err);
    process.exit(1);
  });
