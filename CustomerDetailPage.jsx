const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * Auto-assign lead based on:
 * - EV model + Vientiane location → EV team
 * - Round-robin among available sales staff otherwise
 */
async function autoAssignLead(leadData) {
  try {
    const evModels = ['BYD', 'NETA', 'MG4', 'ORA', 'Aion', 'Tesla'];
    const isEV = leadData.vehicleType === 'EV' ||
      evModels.some(m => leadData.interestedModel.toUpperCase().includes(m.toUpperCase()));

    const teamFilter = isEV ? { team: 'EV' } : { team: { not: 'EV' } };

    // Find the salesperson with the fewest active leads in the matching team
    const salespeople = await prisma.user.findMany({
      where: { role: 'SALES', isActive: true, ...teamFilter },
      include: {
        _count: {
          select: {
            assignedLeads: {
              where: { status: { notIn: ['LOST', 'BOOKED', 'COLD'] } },
            },
          },
        },
      },
    });

    if (salespeople.length === 0) {
      // Fallback: any active sales person
      const fallback = await prisma.user.findFirst({
        where: { role: 'SALES', isActive: true },
        orderBy: { createdAt: 'asc' },
      });
      return fallback?.id || null;
    }

    // Pick the one with fewest active leads (load balance)
    salespeople.sort((a, b) => a._count.assignedLeads - b._count.assignedLeads);
    return salespeople[0].id;
  } catch (err) {
    console.error('Auto-assign failed:', err);
    return null;
  }
}

/**
 * Check if first contact KPI was met (within 15 minutes of lead creation)
 */
function checkFirstContactKPI(lead) {
  if (!lead.firstContactAt) return { met: false, minutesTaken: null };
  const diff = (lead.firstContactAt - lead.createdAt) / 1000 / 60;
  return { met: diff <= 15, minutesTaken: Math.round(diff) };
}

module.exports = { autoAssignLead, checkFirstContactKPI };
