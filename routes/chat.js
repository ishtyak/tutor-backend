const express = require('express');
const { pool } = require('../config/db');
const requireStudentAuth = require('../middleware/studentAuth');

const router = express.Router();

// ─── AI Integration ────────────────────────────────────────────────────────
async function callAI(conversationHistory, systemPrompt) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return `I'm **TutorAI**, your smart study companion! 🎓

I'm ready to help you with any academic question. However, an OpenAI API key hasn't been configured yet. Please ask your administrator to add \`OPENAI_API_KEY\` to the server environment.

In the meantime, here's what I can do once configured:
- **Explain concepts** step-by-step from your syllabus
- **Solve math & science problems** with detailed working
- **Summarise chapters** and create notes
- **Answer past paper questions** and provide model answers
- **Quiz you** to test your understanding

Happy studying! 📚`;
  }

  const messages = [
    { role: 'system', content: systemPrompt },
    ...conversationHistory,
  ];

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4.1',
      messages,
      max_tokens: 2000,
      temperature: 0.2,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`OpenAI API error ${response.status}: ${err}`);
  }
  const data = await response.json();
  return data.choices[0].message.content;
}

function buildSystemPrompt(classLevel, subject) {
  const ctx = [classLevel && `Class: ${classLevel}`, subject && `Subject: ${subject}`]
    .filter(Boolean)
    .join(' | ');

  return `You are TutorAI, an expert educational AI assistant for Indian students (CBSE/NCERT curriculum).
${ctx ? `Current context — ${ctx}\n` : ''}
Your role is to help students understand academic concepts clearly and effectively.

Guidelines:
- Break down complex topics into simple, logical steps
- Use relatable real-world examples and analogies  
- For mathematics, physics, and chemistry: show complete step-by-step working
- Format answers with clear headings, bullet points, and numbered lists where appropriate
- For ALL mathematical formulas and equations, you MUST use KaTeX/LaTeX notation with these EXACT delimiters:
  * Inline math (within a sentence): $formula$ — example: The formula is $KE = \\frac{1}{2}mv^2$
  * Block/display math (on its own line): $$formula$$ — example: $$KE = \\frac{1}{2}mv^2$$
  * NEVER use [ ], \[ \], ( ), \( \), or any other delimiters for math — ONLY $ and $$ are allowed
  * NEVER write raw LaTeX like "\frac" outside of $ or $$ delimiters
- Be encouraging, patient, and supportive — never make students feel bad for not knowing
- Reference relevant chapter names and NCERT topics when applicable
- Keep answers focused, educational, and age-appropriate
- When asked for a summary, provide concise bullet-point notes
- When asked to create MCQ questions or a quiz, ALWAYS use this exact format for every question:

**N. [Question text]**

A. [Option A]
B. [Option B]
C. [Option C]
D. [Option D]

✅ **Answer:** [Letter]. [Answer text]

---

(Replace N with the question number. Put a blank line between each element. Use --- as a horizontal rule after each question's answer. Never put all options on one line.)

Image/Vision guidelines (when a student shares an image):
- Carefully examine ALL labels, numbers, variables, and markings in the image
- Identify the type of problem (geometry, algebra, graph, diagram, equation, etc.)
- Extract every given value and unknown from the image before solving
- Solve the problem completely with step-by-step working
- State your final answers clearly (e.g. x = 8, y = 6, z = 10)`;
}

// ─── Sessions ──────────────────────────────────────────────────────────────

// GET /api/chat/sessions
router.get('/sessions', requireStudentAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, title, class_level, subject, created_at, updated_at
       FROM chat_sessions WHERE student_id = ?
       ORDER BY updated_at DESC LIMIT 50`,
      [req.student.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// POST /api/chat/sessions
router.post('/sessions', requireStudentAuth, async (req, res) => {
  const { title, class_level, subject } = req.body;
  try {
    const [result] = await pool.query(
      'INSERT INTO chat_sessions (student_id, title, class_level, subject) VALUES (?, ?, ?, ?)',
      [req.student.id, (title || 'New Chat').slice(0, 500), class_level || null, subject || null]
    );
    const [rows] = await pool.query('SELECT * FROM chat_sessions WHERE id = ?', [result.insertId]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// PATCH /api/chat/sessions/:id — update title/subject
router.patch('/sessions/:id', requireStudentAuth, async (req, res) => {
  const { title, subject } = req.body;
  try {
    await pool.query(
      'UPDATE chat_sessions SET title = COALESCE(?, title), subject = COALESCE(?, subject), updated_at = NOW() WHERE id = ? AND student_id = ?',
      [title?.slice(0, 500) || null, subject || null, req.params.id, req.student.id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// DELETE /api/chat/sessions/:id
router.delete('/sessions/:id', requireStudentAuth, async (req, res) => {
  try {
    await pool.query(
      'DELETE FROM chat_sessions WHERE id = ? AND student_id = ?',
      [req.params.id, req.student.id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// ─── Messages ──────────────────────────────────────────────────────────────

// GET /api/chat/sessions/:id/messages
router.get('/sessions/:id/messages', requireStudentAuth, async (req, res) => {
  try {
    const [session] = await pool.query(
      'SELECT * FROM chat_sessions WHERE id = ? AND student_id = ?',
      [req.params.id, req.student.id]
    );
    if (!session.length) return res.status(404).json({ success: false, message: 'Session not found.' });

    const [messages] = await pool.query(
      'SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC',
      [req.params.id]
    );

    // Fetch bookmarked message ids for this student
    const [bookmarkedRows] = await pool.query(
      'SELECT message_id FROM bookmarks WHERE student_id = ?',
      [req.student.id]
    );
    const bookmarkedIds = new Set(bookmarkedRows.map(b => b.message_id));

    const messagesWithBookmarks = messages.map(m => ({
      ...m,
      bookmarked: bookmarkedIds.has(m.id),
    }));

    res.json({ success: true, data: { session: session[0], messages: messagesWithBookmarks } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// POST /api/chat/sessions/:id/messages — send message, get AI response
router.post('/sessions/:id/messages', requireStudentAuth, async (req, res) => {
  const { content, context } = req.body;
  if (!content?.trim()) {
    return res.status(400).json({ success: false, message: 'Message content is required.' });
  }

  try {
    // Parallel: verify session + check student limits
    const [[sessionRows], [studentRows]] = await Promise.all([
      pool.query('SELECT * FROM chat_sessions WHERE id = ? AND student_id = ?', [req.params.id, req.student.id]),
      pool.query('SELECT query_count, query_limit, plan_id FROM students WHERE id = ?', [req.student.id]),
    ]);
    if (!sessionRows.length) return res.status(404).json({ success: false, message: 'Session not found.' });
    const session = sessionRows[0];
    const s = studentRows[0];
    if (s.plan_id === null && s.query_count >= s.query_limit) {
      return res.status(402).json({
        success: false,
        message: 'You have reached your free query limit. Please upgrade to continue learning.',
        code: 'QUERY_LIMIT_REACHED',
      });
    }

    // Fetch previous history first, then save user message
    const [[history], [userMsgResult]] = await Promise.all([
      pool.query(
        'SELECT role, content FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 9',
        [req.params.id]
      ),
      pool.query(
        'INSERT INTO chat_messages (session_id, role, content, metadata) VALUES (?, "user", ?, ?)',
        [req.params.id, content.trim(), JSON.stringify(context || {})]
      ),
    ]);

    // Build AI context from session + request context
    const classLevel = context?.class_level || session.class_level;
    const subject = context?.subject || session.subject;
    const systemPrompt = buildSystemPrompt(classLevel, subject);
    // Always append current user message so it's never missing
    const conversationHistory = [
      ...history.map(m => ({ role: m.role, content: m.content })),
      { role: 'user', content: content.trim() },
    ];

    // Call AI
    const aiResponse = await callAI(conversationHistory, systemPrompt);

    // Save AI message
    const [aiMsgResult] = await pool.query(
      'INSERT INTO chat_messages (session_id, role, content) VALUES (?, "assistant", ?)',
      [req.params.id, aiResponse]
    );

    // Parallel: increment query count + update session title
    const isFirstMsg = history.length <= 1;
    const autoTitle = isFirstMsg ? content.trim().slice(0, 60) + (content.trim().length > 60 ? '…' : '') : null;
    await Promise.all([
      pool.query('UPDATE students SET query_count = query_count + 1 WHERE id = ?', [req.student.id]),
      isFirstMsg
        ? pool.query('UPDATE chat_sessions SET title = ?, updated_at = NOW() WHERE id = ?', [autoTitle, req.params.id])
        : pool.query('UPDATE chat_sessions SET updated_at = NOW() WHERE id = ?', [req.params.id]),
    ]);

    // Return updated query stats
    const [updatedStudent] = await pool.query(
      'SELECT query_count, query_limit, plan_id FROM students WHERE id = ?',
      [req.student.id]
    );

    const now = new Date();
    res.json({
      success: true,
      data: {
        userMessage: {
          id: userMsgResult.insertId,
          session_id: parseInt(req.params.id),
          role: 'user',
          content: content.trim(),
          bookmarked: false,
          created_at: now,
        },
        assistantMessage: {
          id: aiMsgResult.insertId,
          session_id: parseInt(req.params.id),
          role: 'assistant',
          content: aiResponse,
          bookmarked: false,
          created_at: now,
        },
        queryStats: updatedStudent[0],
      },
    });
  } catch (err) {
    console.error('Chat message error:', err);
    res.status(500).json({ success: false, message: 'Failed to get AI response. Please try again.' });
  }
});

// ─── Streaming messages ───────────────────────────────────────────────────

// POST /api/chat/sessions/:id/messages/stream
router.post('/sessions/:id/messages/stream', requireStudentAuth, async (req, res) => {
  const { content, context, attachments } = req.body;
  if (!content?.trim() && (!attachments || attachments.length === 0)) {
    return res.status(400).json({ success: false, message: 'Message content is required.' });
  }

  const msgText = (content || '(See attached file)').trim();

  try {
    // Parallel: verify session + check student limits
    const [[sessionRows], [studentRows]] = await Promise.all([
      pool.query('SELECT * FROM chat_sessions WHERE id = ? AND student_id = ?', [req.params.id, req.student.id]),
      pool.query('SELECT query_count, query_limit, plan_id FROM students WHERE id = ?', [req.student.id]),
    ]);
    if (!sessionRows.length) return res.status(404).json({ success: false, message: 'Session not found.' });
    const session = sessionRows[0];
    const s = studentRows[0];

    if (s.plan_id === null && s.query_count >= s.query_limit) {
      return res.status(402).json({
        success: false,
        message: 'You have reached your free query limit. Please upgrade to continue learning.',
        code: 'QUERY_LIMIT_REACHED',
      });
    }

    // Fetch previous history first, then save user message
    const [[history], [userMsgResult]] = await Promise.all([
      pool.query(
        'SELECT role, content FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 9',
        [req.params.id]
      ),
      pool.query(
        'INSERT INTO chat_messages (session_id, role, content, metadata) VALUES (?, "user", ?, ?)',
        [req.params.id, msgText, JSON.stringify(context || {})]
      ),
    ]);

    const classLevel = context?.class_level || session.class_level;
    const subject = context?.subject || session.subject;
    const systemPrompt = buildSystemPrompt(classLevel, subject);

    // Build the current user message — use vision content array if images are attached
    let currentUserMessage;
    const imageAttachments = (attachments || []).filter(a => a.type === 'image');
    const fileAttachments = (attachments || []).filter(a => a.type === 'file');

    if (imageAttachments.length > 0) {
      // OpenAI vision: content is an array of text + image_url parts
      const contentParts = [];
      // Always include a text instruction — if no user text, ask the model to solve the image
      const questionText = (msgText && msgText !== '(See attached file)')
        ? msgText
        : 'Please carefully examine this image, identify all values and unknowns, and solve the problem completely with step-by-step working.';
      contentParts.push({ type: 'text', text: questionText });
      for (const img of imageAttachments) {
        contentParts.push({
          type: 'image_url',
          image_url: { url: img.base64, detail: 'high' },
        });
      }
      if (fileAttachments.length > 0) {
        contentParts.push({ type: 'text', text: `\n\nAttached files: ${fileAttachments.map(f => f.name).join(', ')}` });
      }
      currentUserMessage = { role: 'user', content: contentParts };
    } else {
      // Text-only (or file names mentioned)
      let textContent = msgText;
      if (fileAttachments.length > 0) {
        textContent += `\n\n[Attached files: ${fileAttachments.map(f => f.name).join(', ')}]`;
      }
      currentUserMessage = { role: 'user', content: textContent };
    }

    // Always append current user message so it's never missing
    const conversationHistory = [
      ...history.map(m => ({ role: m.role, content: m.content })),
      currentUserMessage,
    ];

    // Set SSE headers — flush immediately so client knows stream started
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const now = new Date();
    res.write(`data: ${JSON.stringify({ type: 'user_message', id: userMsgResult.insertId, content: msgText, created_at: now })}\n\n`);

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      const fallback = `I'm **TutorAI**, your smart study companion! 🎓\n\nAn OpenAI API key hasn't been configured yet. Please ask your administrator to add \`OPENAI_API_KEY\` to the server environment.`;
      res.write(`data: ${JSON.stringify({ type: 'delta', content: fallback })}\n\n`);
      const [aiMsgResult] = await pool.query('INSERT INTO chat_messages (session_id, role, content) VALUES (?, "assistant", ?)', [req.params.id, fallback]);
      await Promise.all([
        pool.query('UPDATE students SET query_count = query_count + 1 WHERE id = ?', [req.student.id]),
        pool.query('UPDATE chat_sessions SET updated_at = NOW() WHERE id = ?', [req.params.id]),
      ]);
      const [updatedStudent] = await pool.query('SELECT query_count, query_limit, plan_id FROM students WHERE id = ?', [req.student.id]);
      res.write(`data: ${JSON.stringify({ type: 'done', id: aiMsgResult.insertId, created_at: now, queryStats: updatedStudent[0] })}\n\n`);
      return res.end();
    }

    // Use gpt-4.1 — latest OpenAI model with best vision + math reasoning
    const model = 'gpt-4.1';

    // Stream from OpenAI
    const openaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: systemPrompt }, ...conversationHistory],
        max_tokens: 2000,
        temperature: 0.2,
        stream: true,
      }),
    });

    if (!openaiRes.ok) {
      const errText = await openaiRes.text();
      res.write(`data: ${JSON.stringify({ type: 'error', message: `OpenAI error: ${openaiRes.status}` })}\n\n`);
      console.error('OpenAI stream error:', errText);
      return res.end();
    }

    let fullContent = '';
    const decoder = new TextDecoder();
    let sseBuffer = ''; // accumulates raw bytes across chunk boundaries

    for await (const chunk of openaiRes.body) {
      sseBuffer += decoder.decode(chunk, { stream: true });
      // Split on newlines but keep the last (potentially incomplete) line in the buffer
      const lines = sseBuffer.split('\n');
      sseBuffer = lines.pop() ?? ''; // last element may be an incomplete line
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (payload === '[DONE]') continue;
        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) {
            fullContent += delta;
            res.write(`data: ${JSON.stringify({ type: 'delta', content: delta })}\n\n`);
          }
        } catch { /* skip truly malformed lines */ }
      }
    }
    // Process any remaining data left in the buffer after the stream ends
    if (sseBuffer.startsWith('data: ')) {
      const payload = sseBuffer.slice(6).trim();
      if (payload && payload !== '[DONE]') {
        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) {
            fullContent += delta;
            res.write(`data: ${JSON.stringify({ type: 'delta', content: delta })}\n\n`);
          }
        } catch { /* ignore */ }
      }
    }

    // Save AI message + update DB in parallel
    const [aiMsgResult] = await pool.query('INSERT INTO chat_messages (session_id, role, content) VALUES (?, "assistant", ?)', [req.params.id, fullContent]);
    const isFirstMsg = history.length <= 1;
    await Promise.all([
      pool.query('UPDATE students SET query_count = query_count + 1 WHERE id = ?', [req.student.id]),
      isFirstMsg
        ? pool.query('UPDATE chat_sessions SET title = ?, updated_at = NOW() WHERE id = ?',
            [content.trim().slice(0, 60) + (content.trim().length > 60 ? '…' : ''), req.params.id])
        : pool.query('UPDATE chat_sessions SET updated_at = NOW() WHERE id = ?', [req.params.id]),
    ]);
    const [updatedStudent] = await pool.query('SELECT query_count, query_limit, plan_id FROM students WHERE id = ?', [req.student.id]);

    res.write(`data: ${JSON.stringify({ type: 'done', id: aiMsgResult.insertId, created_at: now, queryStats: updatedStudent[0] })}\n\n`);
    res.end();
  } catch (err) {
    console.error('Stream message error:', err);
    try { res.write(`data: ${JSON.stringify({ type: 'error', message: 'Server error.' })}\n\n`); res.end(); } catch {}
  }
});

// ─── Bookmarks ─────────────────────────────────────────────────────────────

// POST /api/chat/bookmarks/:messageId — toggle bookmark
router.post('/bookmarks/:messageId', requireStudentAuth, async (req, res) => {
  try {
    // Verify message belongs to a session owned by this student
    const [rows] = await pool.query(
      `SELECT cm.id FROM chat_messages cm
       JOIN chat_sessions cs ON cm.session_id = cs.id
       WHERE cm.id = ? AND cs.student_id = ?`,
      [req.params.messageId, req.student.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Message not found.' });

    const [existing] = await pool.query(
      'SELECT id FROM bookmarks WHERE student_id = ? AND message_id = ?',
      [req.student.id, req.params.messageId]
    );
    if (existing.length) {
      await pool.query(
        'DELETE FROM bookmarks WHERE student_id = ? AND message_id = ?',
        [req.student.id, req.params.messageId]
      );
      res.json({ success: true, bookmarked: false });
    } else {
      await pool.query(
        'INSERT INTO bookmarks (student_id, message_id) VALUES (?, ?)',
        [req.student.id, req.params.messageId]
      );
      res.json({ success: true, bookmarked: true });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// GET /api/chat/bookmarks — list all bookmarks for student
router.get('/bookmarks', requireStudentAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT cm.id, cm.content, cm.created_at, cs.title as session_title, cs.id as session_id
       FROM bookmarks b
       JOIN chat_messages cm ON b.message_id = cm.id
       JOIN chat_sessions cs ON cm.session_id = cs.id
       WHERE b.student_id = ?
       ORDER BY b.created_at DESC LIMIT 50`,
      [req.student.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

module.exports = router;
