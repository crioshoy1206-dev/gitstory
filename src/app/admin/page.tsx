"use client";
// 관리자 전용: 계정에 AI 토큰 지급. 권한은 서버(/api/admin/credits)가 ADMIN_EMAILS로 확인한다.
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import type { User } from "firebase/auth";
import { callApi, fetchUsage, signInWithGoogle, watchUser } from "@/legacy/cloud";

type Grant = { uid: string; email: string; credits: number };

export default function Admin() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [admin, setAdmin] = useState<boolean | undefined>(undefined);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [log, setLog] = useState<(Grant & { amount: number })[]>([]);

  useEffect(() => watchUser(setUser), []);
  useEffect(() => {
    if (user) fetchUsage().then((u) => setAdmin(!!u.admin)).catch(() => setAdmin(false));
  }, [user]);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const n = Number(amount);
    if (!to.trim()) return setMsg("받을 계정을 적어 주세요");
    if (!Number.isInteger(n) || n < 1) return setMsg("토큰은 1 이상의 정수로 적어 주세요");
    setBusy(true);
    setMsg("");
    try {
      const r = await callApi<Grant>("/api/admin/credits", { method: "POST", body: JSON.stringify({ to: to.trim(), amount: n }) });
      setLog((l) => [{ ...r, amount: n }, ...l]);
      setMsg(`${r.email || r.uid}에게 ${n.toLocaleString()} 토큰을 지급했어요. 잔액 ${r.credits.toLocaleString()}`);
      setAmount("");
    } catch (e) {
      setMsg((e as { body?: { error?: string } }).body?.error || (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (user === undefined) return null;
  return (
    <main className="doc">
      <p className="caption"><Link href="/">← GitStory로 돌아가기</Link></p>
      <h1>관리자 · 토큰 지급</h1>
      {!user ? (
        <p><button className="btn btn-primary" type="button" onClick={() => signInWithGoogle().catch(() => {})}>구글로 로그인</button></p>
      ) : admin === undefined ? (
        <p className="caption">확인 중…</p>
      ) : !admin ? (
        <p>관리자 계정이 아니에요.</p>
      ) : (
        <>
          <p className="caption">지급한 토큰은 받는 사람의 충전 잔액에 더해지고, 하루 한도를 다 쓴 뒤에 차감돼요. 이메일로 찾으려면 그 사람이 한 번은 앱에 로그인해 있어야 해요.</p>
          <form className="stack" onSubmit={submit} autoComplete="off">
            <label htmlFor="adm-to"><b>받을 계정</b> (이메일 또는 uid)</label>
            <input className="form-control" id="adm-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="writer@example.com" />
            <label htmlFor="adm-amt"><b>지급할 토큰</b></label>
            <input className="form-control" id="adm-amt" type="number" min={1} step={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50000" />
            <p><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "지급 중" : "지급하기"}</button></p>
            <p role="status" aria-live="polite">{msg}</p>
          </form>
          {log.length > 0 && (
            <table>
              <thead><tr><th>계정</th><th>지급</th><th>지급 후 잔액</th></tr></thead>
              <tbody>{log.map((g, i) => <tr key={i}><td>{g.email || g.uid}</td><td>+{g.amount.toLocaleString()}</td><td>{g.credits.toLocaleString()}</td></tr>)}</tbody>
            </table>
          )}
        </>
      )}
    </main>
  );
}
