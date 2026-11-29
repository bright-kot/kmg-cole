// @vitest-environment node
// Real migrations on PGlite: RLS policies and triggers, played as each role of two schools.
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, seedTwoSchools, type Db } from "./harness";

let db: Db;
let a: Awaited<ReturnType<typeof seedTwoSchools>>["a"];
let b: Awaited<ReturnType<typeof seedTwoSchools>>["b"];

beforeAll(async () => {
  db = await createDb();
  ({ a, b } = await seedTwoSchools(db));
}, 120_000);

const count = async (sql: string, params: unknown[] = []) =>
  Number((await db.one<{ n: number }>(`select count(*)::int as n from (${sql}) t`, params)).n);

describe("isolation entre écoles", () => {
  it("la direction de A ne voit aucun élève, note ni paiement de B", async () => {
    await db.as(a.directionId, async () => {
      expect(await count(`select 1 from public.students where school_id = $1`, [b.schoolId])).toBe(
        0,
      );
      expect(await count(`select 1 from public.students`)).toBe(1);
      expect(await count(`select 1 from public.payments where school_id = $1`, [b.schoolId])).toBe(
        0,
      );
    });
  });

  it("refuse de lier un parent de A à un élève de B (faille corrigée)", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(
          `insert into public.parent_students(school_id, parent_id, student_id) values ($1,$2,$3)`,
          [a.schoolId, a.parentId, b.studentId],
        ),
      ).rejects.toThrow(/Référence invalide \(élève\)/);
    });
  });

  it("refuse d'affecter un enseignant de A à une classe de B", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(
          `insert into public.teacher_assignments(school_id, teacher_id, class_id, subject_id) values ($1,$2,$3,$4)`,
          [a.schoolId, a.teacherId, b.classId, b.subjectId],
        ),
      ).rejects.toThrow(/Référence invalide \(classe\)/);
    });
  });

  it("refuse d'affecter comme enseignant un compte qui n'est pas enseignant de l'école", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(
          `insert into public.teacher_assignments(school_id, teacher_id, class_id, subject_id) values ($1,$2,$3,$4)`,
          [a.schoolId, b.teacherId, a.classId, a.subjectId],
        ),
      ).rejects.toThrow(/Référence invalide \(enseignant\)/);
    });
  });

  it("refuse d'inscrire un élève de B dans une classe de A", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(
          `insert into public.enrollments(school_id, student_id, class_id, year_id) values ($1,$2,$3,$4)`,
          [a.schoolId, b.studentId, a.classId, a.yearId],
        ),
      ).rejects.toThrow(/Référence invalide \(élève\)/);
    });
  });

  it("un parent ne voit que son enfant ; un enseignant ne voit que ses classes", async () => {
    await db.as(a.parentId, async () => {
      expect(await count(`select 1 from public.students`)).toBe(1);
      expect(await count(`select 1 from public.students where id = $1`, [b.studentId])).toBe(0);
    });
    await db.as(a.teacherId, async () => {
      expect(
        await count(`select 1 from public.enrollments where school_id = $1`, [b.schoolId]),
      ).toBe(0);
    });
  });
});

describe("paiements", () => {
  let paymentId: string;

  beforeAll(async () => {
    await db.as(a.directionId, async () => {
      paymentId = (
        await db.one<{ id: string }>(
          `insert into public.payments(school_id, enrollment_id, fee_item_id, amount, currency) values ($1,$2,$3,20,'USD') returning id`,
          [a.schoolId, a.enrollmentId, a.feeId],
        )
      ).id;
    });
  });

  it("numérote le reçu par école", async () => {
    const p = await db.one<{ receipt_no: string }>(
      `select receipt_no from public.payments where id = $1`,
      [paymentId],
    );
    expect(p.receipt_no).toBe("REC-000001");
  });

  it("refuse un frais d'une autre classe ou école", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(
          `insert into public.payments(school_id, enrollment_id, fee_item_id, amount, currency) values ($1,$2,$3,20,'USD')`,
          [a.schoolId, a.enrollmentId, b.feeId],
        ),
      ).rejects.toThrow(/Paiement invalide/);
    });
  });

  it("ne se supprime pas et ne se modifie pas", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(`delete from public.payments where id = $1`, [paymentId]),
      ).rejects.toThrow(/permission denied/);
      await expect(
        db.query(`update public.payments set amount = 1 where id = $1`, [paymentId]),
      ).rejects.toThrow(/ne se modifie pas/);
    });
  });

  it("empêche de supprimer l'inscription d'un élève qui a payé", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(`delete from public.enrollments where id = $1`, [a.enrollmentId]),
      ).rejects.toThrow(/foreign key/);
    });
  });

  it("s'annule avec un motif, une seule fois", async () => {
    await db.as(a.directionId, async () => {
      await expect(
        db.query(`update public.payments set cancelled_at = now() where id = $1`, [paymentId]),
      ).rejects.toThrow(/motif/);
      await db.query(
        `update public.payments set cancelled_at = now(), cancel_reason = 'Erreur de saisie' where id = $1`,
        [paymentId],
      );
      await expect(
        db.query(
          `update public.payments set cancelled_at = null, cancel_reason = null where id = $1`,
          [paymentId],
        ),
      ).rejects.toThrow(/déjà annulé/);
    });
    const p = await db.one<{ cancelled_by: string }>(
      `select cancelled_by from public.payments where id = $1`,
      [paymentId],
    );
    expect(p.cancelled_by).toBe(a.directionId);
  });

  it("un paiement renvoyé (même id) ne crée pas de trou dans les reçus", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    const send = () =>
      db.query(
        `insert into public.payments(id, school_id, enrollment_id, fee_item_id, amount, currency)
         values ($1,$2,$3,$4,5,'USD') on conflict (id) do nothing`,
        [id, a.schoolId, a.enrollmentId, a.feeId],
      );
    await db.as(a.directionId, async () => {
      await send();
      await send();
    });
    const rows = (
      await db.query<{ receipt_no: string }>(
        `select receipt_no from public.payments where school_id = $1 order by receipt_no`,
        [a.schoolId],
      )
    ).rows;
    expect(rows.map((r) => r.receipt_no)).toEqual(["REC-000001", "REC-000002"]);
  });

  it("un parent ne peut pas enregistrer de paiement", async () => {
    await db.as(a.parentId, async () => {
      await expect(
        db.query(
          `insert into public.payments(school_id, enrollment_id, fee_item_id, amount, currency) values ($1,$2,$3,20,'USD')`,
          [a.schoolId, a.enrollmentId, a.feeId],
        ),
      ).rejects.toThrow(/row-level security/);
    });
  });
});

describe("notes", () => {
  const upsert = (score: number, at: string, period = "P1") =>
    db.query(
      `insert into public.grades(school_id, enrollment_id, subject_id, period, score, client_updated_at)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (enrollment_id, subject_id, period)
       do update set score = excluded.score, client_updated_at = excluded.client_updated_at`,
      [a.schoolId, a.enrollmentId, a.subjectId, period, score, at],
    );
  const score = async (period = "P1") =>
    Number(
      (
        await db.one<{ score: string }>(
          `select score from public.grades where enrollment_id = $1 and period = $2`,
          [a.enrollmentId, period],
        )
      ).score,
    );

  it("l'enseignant saisit ; la saisie hors connexion plus ancienne est ignorée", async () => {
    await db.as(a.teacherId, async () => {
      await upsert(15, "2026-11-29T10:00:00Z");
      await upsert(12, "2026-11-29T09:00:00Z"); // arrivée en retard, saisie plus ancienne
    });
    expect(await score()).toBe(15);
    await db.as(a.teacherId, () => upsert(17, "2026-11-29T11:00:00Z"));
    expect(await score()).toBe(17);
  });

  it("refuse une note au-dessus du maximum (examen = double)", async () => {
    await db.as(a.teacherId, async () => {
      await expect(upsert(21, "2026-11-29T12:00:00Z", "P2")).rejects.toThrow(/maximum \(20\)/);
      await upsert(40, "2026-11-29T12:00:00Z", "EX1");
    });
  });

  it("un enseignant d'une autre école ne peut pas noter", async () => {
    await db.as(b.teacherId, async () => {
      await expect(upsert(10, "2026-11-29T13:00:00Z", "P3")).rejects.toThrow(/row-level security/);
    });
  });

  it("une période clôturée par la direction n'accepte plus de note", async () => {
    await db.as(a.teacherId, async () => {
      await expect(
        db.query(
          `insert into public.grade_locks(school_id, class_id, period) values ($1,$2,'P1')`,
          [a.schoolId, a.classId],
        ),
      ).rejects.toThrow(/row-level security/);
    });
    await db.as(a.directionId, () =>
      db.query(`insert into public.grade_locks(school_id, class_id, period) values ($1,$2,'P1')`, [
        a.schoolId,
        a.classId,
      ]),
    );
    await db.as(a.teacherId, async () => {
      await expect(upsert(5, "2026-11-29T14:00:00Z")).rejects.toThrow(/Période P1 clôturée/);
    });
    expect(await score()).toBe(17);
  });
});

describe("rappels", () => {
  it("le parent peut seulement marquer « lu »", async () => {
    const { id } = await db.as(a.directionId, () =>
      db.one<{ id: string }>(
        `insert into public.reminders(school_id, student_id, message) values ($1,$2,'Tranche 2 due') returning id`,
        [a.schoolId, a.studentId],
      ),
    );
    await db.as(a.parentId, async () => {
      await expect(
        db.query(`update public.reminders set message = 'Payé' where id = $1`, [id]),
      ).rejects.toThrow(/seulement marquer/);
      await db.query(`update public.reminders set read_at = now() where id = $1`, [id]);
    });
    await db.as(b.parentId, async () => {
      expect(await count(`select 1 from public.reminders where id = $1`, [id])).toBe(0);
    });
  });
});
