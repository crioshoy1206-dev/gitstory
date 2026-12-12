// 관리자: 원하는 계정에 AI 토큰(충전 잔액 users/{uid}.credits)을 지급한다. 관리자만(ADMIN_EMAILS).
//   POST { to: 이메일 또는 uid, amount: 지급할 토큰 수 }
// 이메일로 찾으려면 그 사용자가 한 번은 앱을 열어(/api/usage) 이메일이 저장돼 있어야 한다.
const MAX_GRANT = 100_000_000;

export async function POST(req: Request) {
  const authorization = req.headers.get("authorization");
  let mods;
  try {
    const [admin, api, fs] = await Promise.all([import("@/lib/admin"), import("@/lib/api"), import("firebase-admin/firestore")]);
    mods = { ...admin, ...api, FieldValue: fs.FieldValue };
  } catch (e) {
    console.error(e);
    return Response.json({ error: `서버 라이브러리 로드 실패: ${(e as Error).message?.slice(0, 160)}` }, { status: 500 });
  }
  try {
    const me = await mods.verifyUser(authorization);
    if (!me.admin) return Response.json({ error: "관리자만 쓸 수 있어요" }, { status: 403 });
    let body: { to?: unknown; amount?: unknown };
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "요청 형식이 잘못됐어요" }, { status: 400 });
    }
    const to = typeof body.to === "string" ? body.to.trim() : "";
    const amount = body.amount;
    if (!to || to.length > 200) return Response.json({ error: "받을 계정(이메일 또는 uid)을 적어 주세요" }, { status: 400 });
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > MAX_GRANT)
      return Response.json({ error: `토큰은 1 ~ ${MAX_GRANT.toLocaleString()} 사이 정수로 적어 주세요` }, { status: 400 });

    const db = mods.adminDb();
    let uid = to;
    if (to.includes("@")) {
      const found = await db.collection("users").where("email", "==", to.toLowerCase()).limit(2).get();
      if (found.empty) return Response.json({ error: "그 이메일로 앱을 연 사용자가 없어요. 상대가 한 번 로그인한 뒤 다시 시도하거나 uid로 적어 주세요" }, { status: 404 });
      if (found.size > 1) return Response.json({ error: "같은 이메일 계정이 여럿이에요. uid로 적어 주세요" }, { status: 409 });
      uid = found.docs[0].id;
    } else if (to.includes("/")) {
      return Response.json({ error: "uid 형식이 아니에요" }, { status: 400 });
    }
    const userRef = db.doc(`users/${uid}`);
    const result = await db.runTransaction(async (tx) => {
      const user = await tx.get(userRef);
      // uid 오타로 아무도 없는 계정에 지급하지 않도록, 앱을 연 적 있는 사용자(문서 있음)만 받는다
      if (!user.exists) return null;
      const credits = (user.get("credits") ?? 0) + amount;
      tx.set(userRef, { credits }, { merge: true });
      tx.create(userRef.collection("grants").doc(), { amount, by: me.email, at: mods.FieldValue.serverTimestamp() });
      return { uid, email: user.get("email") ?? "", credits };
    });
    if (!result) return Response.json({ error: "그 uid의 사용자를 찾지 못했어요" }, { status: 404 });
    return Response.json(result);
  } catch (e) {
    return mods.errorResponse(e);
  }
}
