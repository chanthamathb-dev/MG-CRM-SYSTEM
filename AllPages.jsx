const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function createNotification(userId, type, title, message, entityId, entityType) {
  try {
    return await prisma.notification.create({
      data: { userId, type, title, message, entityId, entityType },
    });
  } catch (err) {
    console.error('Notification creation failed:', err.message);
  }
}

module.exports = { createNotification };
