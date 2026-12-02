import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

function toIsoUtc(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function toDbTimestamp(val) {
  if (!val) return new Date().toISOString();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function formatDateOnly(val) {
  if (!val) return "";
  if (typeof val === "string") return val.slice(0, 10);
  const d = new Date(val);
  return d.toISOString().slice(0, 10);
}

function transactionRow(row) {
  const out = {
    id: String(row.id),
    type: row.type,
    date: formatDateOnly(row.transaction_date),
    createdAt: toIsoUtc(row.created_at),
    amount: Number(row.amount),
  };

  if (row.type === "expense") {
    return {
      ...out,
      category: row.category ?? "",
      notes: row.notes ?? "",
    };
  }

  const res = {
    ...out,
    customer: row.customer,
    quantity: Number(row.quantity),
    unit: row.unit,
    unitPrice: Number(row.unit_price),
    status: row.payment_status,
    method: row.payment_method,
  };

  if (row.paid_at) {
    res.paidAt = toIsoUtc(row.paid_at);
  }
  return res;
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  if (!process.env.DATABASE_URL) {
    return res.status(500).json({ error: "DATABASE_URL belum diatur di Environment Variables." });
  }

  try {
    if (req.method === "GET") {
      const sql = `
        SELECT
          i.id,
          'income' AS type,
          i.transaction_date,
          i.created_at,
          i.amount,
          i.quantity,
          i.unit,
          i.unit_price,
          i.payment_status,
          i.payment_method,
          i.paid_at,
          c.name AS customer,
          '' AS category,
          '' AS notes
        FROM income_transactions i
        JOIN customers c ON c.id = i.customer_id
        UNION ALL
        SELECT
          e.id,
          'expense' AS type,
          e.transaction_date,
          e.created_at,
          e.amount,
          0::numeric AS quantity,
          '' AS unit,
          0::numeric AS unit_price,
          '' AS payment_status,
          '' AS payment_method,
          NULL::timestamptz AS paid_at,
          '' AS customer,
          e.category,
          COALESCE(e.notes, '') AS notes
        FROM expense_transactions e
        ORDER BY created_at DESC
      `;

      const [txRes, custRes] = await Promise.all([
        pool.query(sql),
        pool.query("SELECT name FROM customers ORDER BY name ASC"),
      ]);

      return res.status(200).json({
        transactions: txRes.rows.map(transactionRow),
        customers: custRes.rows.map((r) => r.name),
      });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Metode tidak didukung." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    if (!body || typeof body !== "object") {
      return res.status(400).json({ error: "JSON tidak valid." });
    }

    const action = body.action || "";

    if (action === "save") {
      const item = body.transaction;
      if (
        !item ||
        typeof item !== "object" ||
        !item.id ||
        !item.date ||
        Number.isNaN(Number(item.amount)) ||
        Number(item.amount) < 0
      ) {
        return res.status(422).json({ error: "Data transaksi tidak valid." });
      }

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const created = toDbTimestamp(item.createdAt);

        if (item.type === "expense") {
          await client.query(
            `INSERT INTO expense_transactions (id, transaction_date, category, amount, notes, created_at)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              String(item.id),
              item.date,
              String(item.category || "Lainnya"),
              Number(item.amount),
              String(item.notes || ""),
              created,
            ]
          );
        } else {
          const name = String(item.customer || "").trim();
          if (
            !name ||
            name.length > 120 ||
            !["Lunas", "Belum Bayar"].includes(item.status) ||
            !["Tunai", "Transfer/QRIS"].includes(item.method) ||
            !["kg", "pakaian"].includes(item.unit)
          ) {
            throw new Error("VALIDATION:Data pemasukan/pelanggan tidak valid.");
          }

          const normalized = name.toLowerCase();
          await client.query("DELETE FROM deleted_customers WHERE normalized_name = $1", [normalized]);

          const custInsert = await client.query(
            `INSERT INTO customers (name, normalized_name)
             VALUES ($1, $2)
             ON CONFLICT (normalized_name)
             DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()
             RETURNING id`,
            [name, normalized]
          );
          const customerId = custInsert.rows[0].id;
          const paidAt = item.paidAt ? toDbTimestamp(item.paidAt) : null;

          await client.query(
            `INSERT INTO income_transactions (
              id, customer_id, transaction_date, quantity, unit, unit_price, amount,
              payment_status, payment_method, paid_at, created_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              String(item.id),
              customerId,
              item.date,
              Number(item.quantity || 0),
              item.unit,
              Number(item.unitPrice || 0),
              Number(item.amount),
              item.status,
              item.method,
              paidAt,
              created,
            ]
          );
        }

        await client.query("COMMIT");
        return res.status(200).json({ ok: true });
      } catch (err) {
        await client.query("ROLLBACK");
        if (typeof err?.message === "string" && err.message.startsWith("VALIDATION:")) {
          return res.status(422).json({ error: err.message.replace("VALIDATION:", "") });
        }
        throw err;
      } finally {
        client.release();
      }
    }

    if (action === "update") {
      const item = body.transaction;
      if (!item || typeof item !== "object" || !item.id || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.date || "")) || Number.isNaN(Number(item.amount)) || Number(item.amount) < 0) {
        return res.status(422).json({ error: "Data transaksi edit tidak valid." });
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        if (item.type === "expense") {
          if (!item.category || String(item.category).length > 80 || String(item.notes || "").length > 120 || Number(item.amount) <= 0) {
            throw new Error("VALIDATION:Kategori, catatan, atau nominal pengeluaran tidak valid.");
          }
          const result = await client.query(
            `UPDATE expense_transactions SET transaction_date=$1, category=$2, amount=$3, notes=$4 WHERE id=$5 RETURNING id`,
            [item.date, String(item.category), Number(item.amount), String(item.notes || ""), String(item.id)]
          );
          if (!result.rowCount) throw new Error("NOT_FOUND:Transaksi pengeluaran tidak ditemukan.");
        } else if (item.type === "income") {
          const name = String(item.customer || "").trim();
          if (!name || name.length > 120 || !["kg", "pakaian"].includes(item.unit) || !["Lunas", "Belum Bayar"].includes(item.status) || !["Tunai", "Transfer/QRIS"].includes(item.method) || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 || !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0) {
            throw new Error("VALIDATION:Data pemasukan/pelanggan tidak valid.");
          }
          const customer = await client.query(
            `INSERT INTO customers (name, normalized_name) VALUES ($1,$2)
             ON CONFLICT (normalized_name) DO UPDATE SET name=EXCLUDED.name, updated_at=NOW() RETURNING id`,
            [name, name.toLowerCase()]
          );
          const existing = await client.query("SELECT payment_status, paid_at FROM income_transactions WHERE id=$1 FOR UPDATE", [String(item.id)]);
          if (!existing.rowCount) throw new Error("NOT_FOUND:Transaksi pemasukan tidak ditemukan.");
          const changedToPaid = existing.rows[0].payment_status !== "Lunas" && item.status === "Lunas";
          const paidAt = item.status === "Belum Bayar" ? null : (changedToPaid ? new Date().toISOString() : (item.paidAt ? toDbTimestamp(item.paidAt) : existing.rows[0].paid_at || new Date().toISOString()));
          const result = await client.query(
            `UPDATE income_transactions SET customer_id=$1, transaction_date=$2, quantity=$3, unit=$4, unit_price=$5, amount=$6, payment_status=$7, payment_method=$8, paid_at=$9 WHERE id=$10 RETURNING id`,
            [customer.rows[0].id, item.date, Number(item.quantity), item.unit, Number(item.unitPrice), Number(item.amount), item.status, item.method, paidAt, String(item.id)]
          );
          if (!result.rowCount) throw new Error("NOT_FOUND:Transaksi pemasukan tidak ditemukan.");
        } else {
          throw new Error("VALIDATION:Jenis transaksi tidak dikenal.");
        }
        await client.query("COMMIT");
        return res.status(200).json({ ok: true, id: String(item.id) });
      } catch (err) {
        await client.query("ROLLBACK");
        if (typeof err?.message === "string" && (err.message.startsWith("VALIDATION:") || err.message.startsWith("NOT_FOUND:"))) {
          const notFound = err.message.startsWith("NOT_FOUND:");
          return res.status(notFound ? 404 : 422).json({ error: err.message.replace(/^(VALIDATION:|NOT_FOUND:)/, "") });
        }
        throw err;
      } finally {
        client.release();
      }
    }

    if (action === "settle") {
      if (!["Tunai", "Transfer/QRIS"].includes(body.method)) {
        return res.status(422).json({ error: "Metode pembayaran tidak valid." });
      }
      const updateRes = await pool.query(
        `UPDATE income_transactions
         SET payment_status = 'Lunas', payment_method = $1, paid_at = NOW()
         WHERE id = $2 AND payment_status = 'Belum Bayar'`,
        [body.method, String(body.id || "")]
      );
      if (updateRes.rowCount === 0) {
        return res.status(409).json({ error: "Piutang tidak ditemukan atau sudah lunas." });
      }
      return res.status(200).json({ ok: true });
    }

    if (action === "delete") {
      const id = String(body.id || "");
      await pool.query("DELETE FROM income_transactions WHERE id = $1", [id]);
      await pool.query("DELETE FROM expense_transactions WHERE id = $1", [id]);
      return res.status(200).json({ ok: true });
    }

    if (action === "delete_customer") {
      const normalized = String(body.name || "").trim().toLowerCase();
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("DELETE FROM customers WHERE normalized_name = $1", [normalized]);
        await client.query(
          `INSERT INTO deleted_customers (normalized_name)
           VALUES ($1)
           ON CONFLICT (normalized_name)
           DO UPDATE SET deleted_at = NOW()`,
          [normalized]
        );
        await client.query("COMMIT");
        return res.status(200).json({ ok: true });
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }

    return res.status(400).json({ error: "Aksi tidak dikenal." });
  } catch (error) {
    console.error("Laundry Vercel API error:", error);
    return res.status(500).json({
      error: "Kesalahan server/database. Periksa DATABASE_URL dan koneksi Neon.",
    });
  }
}