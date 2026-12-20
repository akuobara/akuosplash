import { PrismaClient } from '@prisma/client'
import { PrismaLibSQL } from '@prisma/adapter-libsql'

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined
}

// === Auto-migración de las columnas de transición semanal ===
// El build de Render NO corre `prisma db push`, así que la primera query a
// "Configuracion" verifica vía SQL crudo que existan las columnas
// transicionSemanaInicio/Fin y las crea si faltan (idempotente; un sondeo
// por instancia). Sin esto, un cliente Prisma nuevo contra una DB sin esas
// columnas revienta con P2022 en TODOS los endpoints que leen Configuracion.
// SQL crudo = inmune a un @prisma/client desactualizado.
let semanaColumnsOk = false

export async function ensureSemanaColumns(): Promise<void> {
  if (semanaColumnsOk) return
  try {
    await db.$queryRawUnsafe('SELECT "transicionSemanaInicio" FROM "Configuracion" LIMIT 1')
    semanaColumnsOk = true
  } catch {
    for (const col of ['transicionSemanaInicio', 'transicionSemanaFin']) {
      try {
        await db.$executeRawUnsafe(`ALTER TABLE "Configuracion" ADD COLUMN "${col}" DATETIME`)
      } catch {
        // ya existe (otra instancia la creó primero) — ok
      }
    }
    semanaColumnsOk = true
  }
}

function createPrismaClient() {
  const adapter = new PrismaLibSQL({
    url: process.env.DATABASE_URL!,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  })
  return new PrismaClient({ adapter }).$extends({
    query: {
      configuracion: {
        async $allOperations({ query, args }) {
          await ensureSemanaColumns()
          return query(args)
        },
      },
    },
  })
}

export const db = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
