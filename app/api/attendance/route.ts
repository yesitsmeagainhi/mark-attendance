import { eq, and, sql, desc, asc } from "drizzle-orm";
import { getDb } from "../../../db";
import { attendance, employees, branches, employeeBranches } from "../../../db/schema";
import { putFile, deleteFile } from "../../../lib/storage";
import { getAppIdentity } from "../../authz";
import { findNearestBranch, findClosestBranch } from "../../../lib/geo-utils";
import { getEffectiveRules } from "../../../lib/rules";
import { pendingMissPunchesForDay, withPendingPunches } from "../../../lib/punch-state";

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Rejected punches leave no trace in the database, so log why (visible in `pm2 logs`). */
function logRejected(employeeId: string, punchType: string, reason: string) {
  console.warn(`[punch rejected] ${new Date().toISOString()} ${employeeId} ${punchType}: ${reason}`);
}

export async function GET() {
  const identity = await getAppIdentity();
  if (!identity || identity.role !== "admin") {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const db = getDb();
  const records = db
    .select({
      id: attendance.id,
      employeeId: attendance.employeeId,
      name: employees.name,
      punchType: attendance.punchType,
      serverTimestamp: attendance.serverTimestamp,
      office: attendance.office,
      photoKey: attendance.photoKey,
    })
    .from(attendance)
    .innerJoin(employees, eq(attendance.employeeId, employees.id))
    .orderBy(desc(attendance.serverTimestamp))
    .limit(100)
    .all();

  return Response.json({ records });
}

export async function POST(request: Request) {
  const identity = await getAppIdentity();
  if (!identity) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    // The connection dropped part-way through the photo. `retry` tells the phone app to resend.
    logRejected(identity.employeeId, "?", "upload interrupted");
    return Response.json(
      { error: "The photo upload was interrupted, so your punch was not saved. Please try again.", retry: true },
      { status: 400 },
    );
  }
  const photo = form.get("photo");
  const employeeId = identity.employeeId;
  const punchType = form.get("punchType") === "OUT" ? "OUT" : "IN";

  if (!employeeId || !(photo instanceof File)) {
    return Response.json(
      { error: "Employee and selfie are required." },
      { status: 400 },
    );
  }
  if (!allowedImageTypes.has(photo.type) || photo.size > 5 * 1024 * 1024) {
    return Response.json(
      { error: "Use a JPEG, PNG or WebP selfie under 5 MB." },
      { status: 400 },
    );
  }

  const db = getDb();

  // The phone app sends the same punchId when it retries. If the first try was
  // saved but its reply got lost, answer with that punch, not "already punched in".
  const sentId = form.get("punchId");
  const punchId = typeof sentId === "string" && UUID_RE.test(sentId) ? sentId.toLowerCase() : null;
  const alreadySaved = () => {
    if (!punchId) return null;
    const saved = db
      .select({ id: attendance.id, serverTimestamp: attendance.serverTimestamp })
      .from(attendance)
      .where(and(eq(attendance.id, punchId), eq(attendance.employeeId, employeeId), eq(attendance.punchType, punchType)))
      .get();
    return saved ? Response.json(saved) : null;
  };
  const savedBefore = alreadySaved();
  if (savedBefore) return savedBefore;

  const employee = db
    .select({ id: employees.id, flexibleHours: employees.flexibleHours, punchAnywhere: employees.punchAnywhere })
    .from(employees)
    .where(and(eq(employees.id, employeeId), eq(employees.active, true)))
    .get();
  if (!employee) {
    return Response.json(
      { error: "Active employee not found." },
      { status: 404 },
    );
  }

  // --- Geo-fence validation ---
  const latitude = form.get("latitude") as string | null;
  const longitude = form.get("longitude") as string | null;

  if (!latitude || !longitude) {
    return Response.json(
      { error: "Location access is required to mark attendance. Please enable GPS and try again." },
      { status: 400 },
    );
  }

  const empLat = parseFloat(latitude);
  const empLon = parseFloat(longitude);
  if (isNaN(empLat) || isNaN(empLon)) {
    return Response.json(
      { error: "Invalid GPS coordinates received." },
      { status: 400 },
    );
  }

  // Validate GPS accuracy — reject readings too inaccurate for geo-fencing.
  // Threshold is 200m: iOS devices indoors often report WiFi/cell-tower
  // positions with 150-200m accuracy that are still positionally valid.
  // The geo-fence check itself will still reject genuinely wrong positions.
  const accuracy = parseFloat(form.get("accuracy") as string || "0");
  if (accuracy > 200 && !employee.punchAnywhere) {
    logRejected(employeeId, punchType, `GPS accuracy ±${Math.round(accuracy)}m`);
    return Response.json(
      { error: `GPS accuracy is too low (±${Math.round(accuracy)}m). Please move to an open area or wait for a better GPS signal and try again.` },
      { status: 400 },
    );
  }

  // Validate GPS freshness — reject readings older than 60 seconds.
  // The web camera workflow (open camera → face detection → capture) can
  // easily take 30-40s, so a 30s threshold caused false rejections on
  // rapid flex-employee punch cycles.  60s is still tight enough that an
  // employee can't walk outside a 200m geo-fence in that window.
  // Prefer the age the phone measured on its own clock (gpsAgeMs): comparing the
  // phone's timestamp with the server clock rejected every punch from a phone
  // whose clock was more than a minute off.
  const gpsAgeMs = parseFloat(form.get("gpsAgeMs") as string || "");
  const gpsTimestamp = parseFloat(form.get("gpsTimestamp") as string || "0");
  const gpsAge = !isNaN(gpsAgeMs) ? gpsAgeMs : gpsTimestamp > 0 ? Date.now() - gpsTimestamp : 0;
  if (gpsAge > 60_000 && !employee.punchAnywhere) {
    logRejected(employeeId, punchType, `GPS expired (${Math.round(gpsAge / 1000)}s old)`);
    return Response.json(
      { error: "GPS location has expired. Please wait for a fresh GPS reading and try again." },
      { status: 400 },
    );
  }

  const allActiveBranches = db
    .select({ id: branches.id, name: branches.name, latitude: branches.latitude, longitude: branches.longitude, radius: branches.radius })
    .from(branches)
    .where(eq(branches.active, true))
    .all();

  // Filter to employee's assigned branches (if any); otherwise allow all
  const assignments = db
    .select({ branchId: employeeBranches.branchId })
    .from(employeeBranches)
    .where(eq(employeeBranches.employeeId, employeeId))
    .all();
  const assignedIds = new Set(assignments.map((a) => a.branchId));
  const activeBranches = assignedIds.size > 0
    ? allActiveBranches.filter((b) => assignedIds.has(b.id))
    : allActiveBranches;

  // Punch-anywhere staff: no geo-fence. The location is still saved with the
  // punch; office is the branch they happen to be at, otherwise "Remote".
  const remoteBranch = employee.punchAnywhere
    ? findNearestBranch(empLat, empLon, activeBranches, accuracy)
    : null;

  if (activeBranches.length === 0 && !employee.punchAnywhere) {
    const assignedNames = assignedIds.size > 0
      ? allActiveBranches.filter((b) => assignedIds.has(b.id)).map((b) => b.name)
      : [];
    return Response.json(
      { error: assignedIds.size > 0
        ? `You are assigned to branch(es) that are currently inactive: ${assignedNames.join(", ") || "unknown"}. Please contact your administrator.`
        : "No office branches are configured. Please contact your administrator." },
      { status: 503 },
    );
  }

  const matchedBranch = employee.punchAnywhere
    ? remoteBranch ?? { name: "Remote" }
    : findNearestBranch(empLat, empLon, activeBranches, accuracy);
  if (!matchedBranch) {
    const closest = findClosestBranch(empLat, empLon, activeBranches);
    logRejected(employeeId, punchType, closest ? `outside geo-fence: ${Math.round(closest.distance)}m from ${closest.name} (allowed ${closest.radius}m, ±${Math.round(accuracy)}m)` : "outside geo-fence");
    const assignedBranchNames = assignedIds.size > 0
      ? activeBranches.map((b) => b.name).join(", ")
      : null;
    return Response.json(
      {
        error: assignedBranchNames
          ? `You are not within the geo-fence of your assigned branch(es): ${assignedBranchNames}. Please move closer and try again.`
          : "You are not within the geo-fence radius of any registered office. Please move closer to your office and try again.",
        geoAlert: closest ? {
          branchName: closest.name,
          distance: Math.round(closest.distance),
          allowedRadius: closest.radius,
        } : null,
      },
      { status: 403 },
    );
  }

  const office = matchedBranch.name;

  // Read the photo before checking punch state: no await may sit between the
  // check and the insert, or a double-tap sends two requests that both pass
  // the check and record two punch-ins in a row.
  const photoBytes = await photo.arrayBuffer();

  // Again after the last await: the first try may have finished meanwhile
  const savedMeanwhile = alreadySaved();
  if (savedMeanwhile) return savedMeanwhile;

  // Multi-cycle punch state machine
  const today = new Date().toISOString().slice(0, 10);
  const todayPunches = db
    .select({
      id: attendance.id,
      punchType: attendance.punchType,
      serverTimestamp: attendance.serverTimestamp,
    })
    .from(attendance)
    .where(
      and(
        eq(attendance.employeeId, employeeId),
        sql`date(${attendance.serverTimestamp}) = ${today}`,
      ),
    )
    .orderBy(asc(attendance.serverTimestamp))
    .all();

  // A miss-punch request awaiting approval counts as that punch, so after a
  // pending "forgot to punch in" request the next punch is a punch-out
  const effectivePunches = withPendingPunches(todayPunches, pendingMissPunchesForDay(employeeId, today));
  const lastPunch = effectivePunches.length > 0 ? effectivePunches[effectivePunches.length - 1] : null;
  const firstIn = effectivePunches.find((p) => p.punchType === "IN");
  const lastIsPending = !!lastPunch && "pending" in lastPunch;

  if (punchType === "IN") {
    if (!lastPunch) {
      // First punch of the day — allowed
    } else if (lastPunch.punchType === "OUT") {
      // Re-entry attempt
      if (employee.flexibleHours) {
        // Flex/lecture employees can start a new session any time after punching out
      } else {
        // Regular employees: check lunch break rules
        const empRules = getEffectiveRules(employeeId);
        if (!empRules.lunch_break_enabled) {
          logRejected(employeeId, punchType, "re-entry not enabled");
          return Response.json(
            { error: "Re-entry is not enabled for your account. Contact your administrator." },
            { status: 403 },
          );
        }
        if (firstIn) {
          const firstInDate = new Date(firstIn.serverTimestamp.replace(" ", "T") + (firstIn.serverTimestamp.includes("Z") ? "" : "Z"));
          const hoursSinceFirstIn = (Date.now() - firstInDate.getTime()) / (1000 * 60 * 60);
          if (hoursSinceFirstIn < empRules.lunch_break_min_hours) {
            const remainingMin = Math.ceil(empRules.lunch_break_min_hours * 60 - hoursSinceFirstIn * 60);
            return Response.json(
              { error: `You must wait at least ${empRules.lunch_break_min_hours} hours after your first punch-in. Please try again in ${remainingMin} minutes.` },
              { status: 400 },
            );
          }
        }
      }
    } else {
      // Last punch was IN — already punched in
      logRejected(employeeId, punchType, lastIsPending ? "pending miss punch-in" : "already punched in");
      return Response.json(
        { error: lastIsPending
          ? "Your miss punch-in request is waiting for approval, so it already counts as your punch-in. Punch out when you leave."
          : "You are already punched in." },
        { status: 409 },
      );
    }
  } else {
    // punchType === "OUT"
    if (!lastPunch || lastPunch.punchType === "OUT") {
      logRejected(employeeId, punchType, lastPunch ? "already punched out" : "no punch-in today");
      return Response.json(
        { error: lastPunch ? "You are already punched out. Punch in first." : "You must punch in before punching out." },
        { status: 400 },
      );
    }
    // Last punch was IN — allowed
  }

  // An id already used by a different punch must not clash with it (or its selfie)
  const idTaken = punchId !== null && !!db.select({ id: attendance.id }).from(attendance).where(eq(attendance.id, punchId)).get();
  const id = punchId && !idTaken ? punchId : crypto.randomUUID();
  const photoKey = `attendance/${today}/${employeeId}/${id}.jpg`;

  putFile(photoKey, photoBytes, { contentType: photo.type });

  try {
    db.insert(attendance)
      .values({
        id,
        employeeId,
        punchType: punchType as "IN" | "OUT",
        photoKey,
        contentType: photo.type,
        office,
        latitude,
        longitude,
        userAgent:
          request.headers.get("user-agent")?.slice(0, 300) || null,
      })
      .run();
  } catch (error) {
    deleteFile(photoKey);
    throw error;
  }

  const record = db
    .select({ serverTimestamp: attendance.serverTimestamp })
    .from(attendance)
    .where(eq(attendance.id, id))
    .get();

  return Response.json({ id, ...record }, { status: 201 });
}
