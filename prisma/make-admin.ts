// npm run make:admin -- someone@example.com
// Gives an existing account the ADMIN role. Needed once, to create the first admin: after that,
// admins can promote other users from the Users admin page.
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run make:admin -- <email of an existing account>");

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, name: true, role: true } });
  if (!user) throw new Error(`No account uses ${email}. Sign up first, then run this again.`);
  if (user.role === "ADMIN") {
    console.log(`${user.name} (${email}) is already an admin.`);
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  console.log(`${user.name} (${email}) is now an admin. They see the Administration pages after reloading.`);
}

main()
  .catch((e) => {
    console.error((e as Error).message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
