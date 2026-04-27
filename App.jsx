const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const errorHandler = (err, req, res, next) => {
  console.error('[ERROR]', err.stack);

  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation error',
      details: err.errors.map(e => ({ field: e.path.join('.'), message: e.message })),
    });
  }

  if (err.code === 'P2002') {
    const field = err.meta?.target?.[0] || 'field';
    return res.status(409).json({ error: `${field} already exists` });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({ error: 'Record not found' });
  }

  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
};

// Audit logger — call after successful mutations
const auditLog = async (userId, action, entityType, entityId, oldValue, newValue, ipAddress) => {
  try {
    await prisma.auditLog.create({
      data: { userId, action, entityType, entityId, oldValue, newValue, ipAddress },
    });
  } catch (e) {
    console.error('Audit log failed:', e.message);
  }
};

module.exports = { errorHandler, auditLog };
