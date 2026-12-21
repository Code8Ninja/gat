"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { gsap } from "gsap";
import {
  AudioLines,
  VolumeX,
  Volume2,
  Wallet,
  ChevronDown,
  ChevronRight,
  Layers3,
  Sparkles,
  ShieldCheck,
  Box,
  X,
  Check,
  ArrowRight,
  Play,
  Zap,
  Info,
  ArrowLeft,
  Settings2,
  Diamond,
  ExternalLink,
  PackageOpen,
  Clock3,
} from "lucide-react";
import {
  Card,
  ChainAdapter,
  Inventory,
  colors,
  networks,
  prices,
  rarity,
  samples,
  tiers,
} from "./model";
const Holo = dynamic(() => import("./Holo"), { ssr: false });
const Foil = dynamic(() => import("./Foil"), { ssr: false });
const short = (s: string) => s.slice(0, 5) + "…" + s.slice(-4);
function Sol() {
  return (
    <i className="sol">
      <b />
      <b />
      <b />
    </i>
  );
}
function Gem({ rank }: { rank: number }) {
  return (
    <Diamond
      size={13}
      strokeWidth={2.5}
      color={colors[rank]}
      fill={colors[rank] + "55"}
    />
  );
}
const preview = (tier: number, net: number): Inventory => ({
  counts: [
    [37500, 10000, 2000, 500],
    [22500, 6000, 1200, 300],
    [15000, 4000, 800, 200],
  ][tier],
  price: net ? ["0.001", "0.003", "0.01"][tier] : prices[tier],
  ready: false,
});
const names = ["Packs", "Collection", "Odds & Fairness"];
export default function Home() {
  const [tier, T] = useState(1),
    [net, N] = useState(0),
    [screen, S] = useState("Packs"),
    [modal, M] = useState(""),
    [addr, A] = useState(""),
    [status, B] = useState(""),
    [err, E] = useState(""),
    [muted, U] = useState(false),
    [reduce, R] = useState(false),
    [fast, F] = useState(false),
    [phase, P] = useState(""),
    [progress, G] = useState(0),
    [card, C] = useState<Card>(samples[0]),
    [demo, D] = useState<Card[]>([]),
    [owned, O] = useState<Card[]>([]),
    [filter, L] = useState("All rarities"),
    [chain, H] = useState("All chains"),
    [to, Z] = useState(""),
    [inv, I] = useState<Inventory[]>([]),
    [pending, J] = useState("");
  const [events, setEvents] = useState<{ name: string; url: string }[]>([]);
  const adapter = useRef<ChainAdapter | null>(null),
    busy = useRef(false),
    dialog = useRef<HTMLDialogElement>(null);
  const pool = inv[tier] || preview(tier, net),
    sum = pool.counts.reduce((a, b) => a + b, 0),
    unit = ["SOL", "ETH", "POL", "BNB"][net],
    price = pool.price + " " + unit,
    key = "request:" + net + ":" + addr;
  useEffect(() => {
    R(matchMedia("(prefers-reduced-motion: reduce)").matches);
    fetch("/api/demo")
      .then((r) => (r.ok ? r.json() : []))
      .then(D)
      .catch(() => {});
    function back() {
      let s = decodeURI(location.hash.slice(1));
      S([...names, "Terms"].includes(s) ? s : "Packs");
      P("");
      M("");
    }
    back();
    window.addEventListener("hashchange", back);
    return () => window.removeEventListener("hashchange", back);
  }, []);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    let done = false;
    I([]);
    setEvents([]);
    J(localStorage.getItem(key) || "");
    async function reload() {
      try {
        if (!adapter.current)
          adapter.current = (await import("./chains")).make(net);
        const a = adapter.current;
        if (done) return;
        const v = await Promise.all(tiers.map((_, i) => a.getPrice(i)));
        if (!done) {
          I(v);
          a.recent()
            .then((e) => {
              if (!done) setEvents(e);
            })
            .catch(() => {});
        }
      } catch {
        if (!done) I([]);
      }
    }
    reload();
    let id = setInterval(reload, 15000);
    return () => {
      done = true;
      clearInterval(id);
    };
  }, [net, addr]);
  function go(s: string) {
    P("");
    M("");
    S(s);
    location.hash = s;
    window.scrollTo(0, 0);
  }
  function popup(s: string) {
    E("");
    M(s);
    Z("");
  }
  function detail(c: Card) {
    C(c);
    popup("Card details");
  }
  async function task(fn: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    E("");
    try {
      await fn();
    } catch (e) {
      E((e instanceof Error ? e.message : "Please try again.").slice(0, 240));
      if (!dialog.current?.open) M("Action failed");
    } finally {
      busy.current = false;
      B("");
    }
  }
  async function logout() {
    await adapter.current?.disconnect().catch(() => {});
    adapter.current = null;
    A("");
    O([]);
    M("");
    H("All chains");
  }
  function connect() {
    task(async () => {
      B("Connecting…");
      const a = (adapter.current ??= (await import("./chains")).make(net));
      let wallet = await a.connect();
      A(wallet);
      M("");
      if ((await a.getPrice(tier).catch(() => null))?.hash)
        O(await a.listCards());
    });
  }
  function start(c: Card) {
    C(c);
    G(0);
    P("tear");
    M("");
    window.scrollTo(0, 0);
  }
  function tryDemo() {
    task(async () => {
      B("Preparing demo…");
      const r = await fetch("/api/demo", {
        method: "POST",
        body: JSON.stringify({ tier, slot: demo.length }),
      });
      const c = await r.json().catch(() => null);
      if (!r.ok)
        throw Error(
          c?.error ||
            "Preview unavailable or 100-preview limit reached. No funds involved.",
        );
      D([...demo, c]);
      start(c);
    });
  }
  function buy() {
    task(async () => {
      let id = pending;
      try {
        if (!id) {
          B("Awaiting signature…");
          id = await adapter.current!.buyPack(tier, pool);
          localStorage.setItem(key, id);
          J(id);
        }
        B("Confirming · waiting for VRF…");
        const c = await adapter.current!.watchReveal(id);
        J("");
        localStorage.removeItem(key);
        O((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
        start(c);
      } catch (e) {
        throw Error(
          (id
            ? "Pending. Payment may have settled; retry this request only. "
            : "Not confirmed. Check wallet history for payment, network fees or bot tax before retrying. ") +
            String(e),
        );
      }
    });
  }
  function tear(x: number) {
    G(x);
    if (x === 1) P("back");
  }
  function open() {
    if (!muted) void new Audio("/rip.wav").play().catch(() => {});
    if (reduce || fast) return tear(1);
    let o = { x: progress };
    P("opening");
    gsap.to(o, {
      x: 1,
      duration: 0.52,
      onUpdate: () => G(o.x),
      onComplete: () => tear(1),
    });
  }
  function pack(i: number) {
    return (
      <button
        key={i}
        aria-pressed={tier === i}
        className={"choice c" + i}
        onClick={() => T(i)}
      >
        <img alt="" src={`/${i}.webp`} />
        <span>
          <strong>{tiers[i]} Pack</strong>
          <small>
            {!net && <Sol />}
            {(inv[i] || preview(i, net)).price} {unit}
          </small>
        </span>
        <i className="check">
          {tier === i && <Check size={14} strokeWidth={3} />}
        </i>
      </button>
    );
  }
  function row(c: Card) {
    return (
      <button key={c.id} className="feature" onClick={() => detail(c)}>
        <img src={c.image} alt="" />
        <span>
          <strong>{c.name}</strong>
          <small style={{ color: colors[c.rank] }}>
            <Gem rank={c.rank} />
            {rarity[c.rank]}
          </small>
        </span>
        <ChevronRight size={17} />
      </button>
    );
  }
  const odds = (
    <div className="odds">
      <b>
        <AudioLines size={19} />
        Drop Odds
      </b>
      {rarity.map((r, i) => (
        <span key={i}>
          <Gem rank={i} />
          {r}{" "}
          <strong>
            {sum ? +((100 * pool.counts[i]) / sum).toFixed(3) : 0}%
          </strong>
        </span>
      ))}
      <button onClick={() => popup("Drop odds")}>
        <Info size={18} /> Details
      </button>
    </div>
  );
  const inventory = [...owned, ...demo].filter(
    (c) =>
      (chain === "All chains" || chain === c.network) &&
      (filter === "All rarities" || filter === rarity[c.rank]),
  );
  return (
    <div
      className={reduce || (fast && !!phase) ? "reduced" : ""}
      data-tier={tier}
    >
      <header>
        <div className="top">
          <button className="brand" onClick={() => go("Packs")}>
            <svg width="40" height="38" viewBox="0 0 42 38">
              <path fill="#ae78ff" d="M10 2H42L36 12H4Z" />
              <path fill="#8550fa" d="M3 15H33L26 25H18L25 36H13L6 24H0Z" />
            </svg>
            RIFT<span>VAULT</span>
          </button>
          <nav>
            {names.map((n) => (
              <button
                key={n}
                className={screen === n ? "active" : ""}
                onClick={() => go(n)}
              >
                {n}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button
              className="icon"
              title={muted ? "Enable sound" : "Mute sound"}
              onClick={() => U(!muted)}
            >
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
            <button className="net" onClick={() => popup("Network")}>
              {!net && <Sol />}
              {networks[net]}
              <ChevronDown size={15} />
            </button>
            <button
              aria-label={addr ? "Wallet" : "Connect wallet"}
              className="wallet"
              onClick={() => popup(addr ? "Wallet" : "Connect wallet")}
            >
              <Wallet size={18} />
              <span>{addr ? short(addr) : "Connect Wallet"}</span>
            </button>
          </div>
        </div>
      </header>
      {screen === "Packs" ? (
        <main>
          <section className={"stage " + (phase ? "playing" : "")}>
            {!phase && (
              <aside className="left">
                <h2>
                  <Layers3 />
                  Select Pack
                </h2>
                {tiers.map((_, i) => pack(i))}
              </aside>
            )}
            <article>
              <div className="eyebrow">
                {phase
                  ? card.network === "Demo"
                    ? "Demo • Not an NFT"
                    : "Verified on-chain"
                  : "Series 01"}
              </div>
              <h1>
                {phase ? (
                  phase === "face" ? (
                    card.name
                  ) : phase === "back" ? (
                    "Card Revealed"
                  ) : (
                    "Rip the seal"
                  )
                ) : (
                  <>
                    {tiers[tier]} <em>Pack</em>
                  </>
                )}
              </h1>
              <div
                className="scene"
                style={
                  phase === "face"
                    ? ({
                        "--accent": colors[card.rank],
                        "--lit": colors[card.rank],
                      } as React.CSSProperties)
                    : undefined
                }
              >
                <div className="ring" />
                <div className="dust">
                  {Array.from({ length: 38 }, (_, i) => (
                    <i
                      key={i}
                      style={{
                        left: (50 + 48 * Math.sin(i * 17)).toFixed(2) + "%",
                        top: (50 + 45 * Math.cos(i * 31)).toFixed(2) + "%",
                        animationDelay: (-i * 0.37).toFixed(2) + "s",
                      }}
                    />
                  ))}
                </div>
                {phase === "back" || phase === "face" ? (
                  <button
                    style={
                      { "--glow": colors[card.rank] } as React.CSSProperties
                    }
                    className={"reveal " + phase}
                    onPointerMove={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      e.currentTarget.style.setProperty(
                        "--x",
                        (100 * (e.clientX - r.left)) / r.width + "%",
                      );
                    }}
                    onClick={() =>
                      phase === "face" ? detail(card) : P("face")
                    }
                  >
                    {phase === "back" ? (
                      <b>RIFT</b>
                    ) : (
                      <>
                        <img alt={card.name} src={card.image} />
                        {!reduce && <Holo />}
                        <strong>{card.name}</strong>
                        <small>
                          <Gem rank={card.rank} />
                          {rarity[card.rank]}
                        </small>
                      </>
                    )}
                  </button>
                ) : (
                  <>
                    <img className="placeholder" alt="" src={`/${tier}.webp`} />
                    <Foil
                      tier={tier}
                      progress={progress}
                      open={!!phase}
                      muted={muted}
                      reduce={reduce}
                      tear={tear}
                    />
                  </>
                )}
              </div>
              {!phase ? (
                <>
                  <p
                    className="supply"
                    title={
                      pool.ready
                        ? "Testnet supply"
                        : "Preview only · Sales closed"
                    }
                  >
                    <Box size={16} />
                    <b>{sum.toLocaleString("en-US")}</b> packs remaining{" "}
                    <span />1 NFT per pack
                  </p>
                  <button
                    className="cta"
                    disabled={!!status}
                    onClick={() =>
                      popup(
                        pending
                          ? "Resume reveal"
                          : addr
                            ? "Purchase pack"
                            : "Connect wallet",
                      )
                    }
                  >
                    {status ||
                      (pending ? (
                        "Resume reveal"
                      ) : (
                        <>
                          Buy Pack <i />
                          {!net && <Sol />}
                          {price}
                        </>
                      ))}
                    <ArrowRight size={21} />
                  </button>
                  <button
                    className="demo"
                    disabled={!!status}
                    onClick={tryDemo}
                  >
                    <Play size={15} fill="currentColor" />
                    Try Demo
                  </button>
                </>
              ) : (
                <>
                  <p className="supply">
                    {phase === "face"
                      ? `${rarity[card.rank]} • Saved to Collection`
                      : phase === "back"
                        ? "Tap your card to flip"
                        : "Drag across the top seal →"}
                  </p>
                  <button
                    className="cta"
                    disabled={phase === "opening"}
                    onClick={() =>
                      phase === "face"
                        ? go("Collection")
                        : phase === "back"
                          ? P("face")
                          : open()
                    }
                  >
                    {phase === "face"
                      ? "View Collection"
                      : phase === "back"
                        ? "Flip Card"
                        : "Open pack"}
                    <PackageOpen size={19} />
                  </button>
                  <div className="controls">
                    <button onClick={() => go("Packs")}>Back</button>
                    {phase !== "face" && (
                      <>
                        <button onClick={() => F(!fast)}>
                          <Zap size={15} />
                          Turbo {fast ? "on" : "off"}
                        </button>
                        <button onClick={() => P("face")}>Skip</button>
                      </>
                    )}
                  </div>
                </>
              )}
            </article>
            {!phase && (
              <aside className="right">
                <h2>
                  <Sparkles />
                  Featured Cards
                </h2>
                {samples.slice(0, 3).map(row)}
                <button
                  className="view"
                  onClick={() => popup("Featured cards")}
                >
                  View all cards <ArrowRight size={15} />
                </button>
              </aside>
            )}
          </section>
          {!phase && (
            <>
              {odds}
              <div className="note">
                {pool.ready
                  ? "Testnet inventory"
                  : "Preview inventory · Testnet sales offline"}
              </div>
              <div className="feed">
                <h2>
                  <Clock3 />
                  Recent Pulls
                </h2>
                {events.length
                  ? events.map((e) => (
                      <a
                        style={{ justifyContent: "start", marginBottom: 12 }}
                        href={e.url}
                        target="_blank"
                        rel="noreferrer"
                        key={e.url}
                      >
                        {e.name}
                        <ExternalLink size={15} />
                      </a>
                    ))
                  : "No verified pulls to display."}
              </div>
            </>
          )}
        </main>
      ) : (
        <main className="sub">
          <button onClick={() => go("Packs")}>
            <ArrowLeft size={16} />
            Back to packs
          </button>
          <h1>{screen}</h1>
          {screen === "Collection" ? (
            <>
              <div className="filters">
                <select value={filter} onChange={(e) => L(e.target.value)}>
                  {["All rarities", ...rarity].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
                <select value={chain} onChange={(e) => H(e.target.value)}>
                  {["All chains", "Demo", ...networks].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </div>
              {!inventory.length ? (
                <section className="panel">
                  <Layers3 />
                  <h3>No cards here yet</h3>
                  <p>
                    Connect on the selected network to load owned cards, or try
                    a demo pack.
                  </p>
                  <button className="cta" onClick={() => go("Packs")}>
                    Browse Packs
                  </button>
                </section>
              ) : (
                <section className="gridcards">
                  {inventory.map((c) => (
                    <button key={c.id} onClick={() => detail(c)}>
                      <img src={c.image} alt="" />
                      <strong>{c.name}</strong>
                      <small style={{ color: colors[c.rank] }}>
                        {rarity[c.rank]} · {c.network}
                      </small>
                    </button>
                  ))}
                </section>
              )}
            </>
          ) : screen === "Terms" ? (
            <section className="panel">
              <h3>Testnet terms</h3>
              <p>
                This is an experimental preview. Demo cards are browser-linked
                records, not tokens. Use only test funds. No buybacks, cash-out,
                or promised financial returns. Art rights remain with the
                creator.
              </p>
              <p>
                Confirmed transfers are irreversible. Verify network, address
                and fees before signing. Failed transactions can still incur
                network fees or a Solana bot tax. A pending reveal does not
                entitle you to a new draw. Reconnect with the same wallet to
                resume.
              </p>
            </section>
          ) : (
            <>
              <div className="filters">{tiers.map((_, i) => pack(i))}</div>
              {odds}
              <section className="panel">
                <h3>
                  {networks[net]} · {tiers[tier]}
                </h3>
                <p>
                  {pool.ready
                    ? "Live testnet inventory"
                    : "Preview only. Sales closed. Demo cards follow a fixed sequence and do not consume inventory."}
                </p>
                {rarity.map((r, i) => (
                  <p key={r} style={{ color: colors[i] }}>
                    {r}: {pool.counts[i].toLocaleString("en-US")} remaining
                  </p>
                ))}
                <h3>One pack, one draw</h3>
                <p>
                  Live packs require verified randomness and draw without
                  replacement from separate network pools. Odds change with
                  inventory. A retry must refer to the original request, never a
                  new draw.
                </p>
                <h3>Manifest SHA-256</h3>
                <p>
                  {pool.hash || "Not published · Required before sales open"}
                </p>
              </section>
            </>
          )}
        </main>
      )}
      <footer>
        <span>© 2026 Riftvault</span>
        <button onClick={() => go("Terms")}>Terms</button>
        <button onClick={() => popup("Preferences")}>
          <Settings2 size={16} />
          Preferences
        </button>
      </footer>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (status) e.preventDefault();
          else M("");
        }}
        onClick={(e) => {
          if (!status && e.target === dialog.current) M("");
        }}
      >
        <section>
          <button
            aria-label="Close"
            className="close"
            disabled={!!status}
            onClick={() => M("")}
          >
            <X />
          </button>
          <h3>{modal}</h3>
          {modal === "Network" &&
            networks.map((n, i) => (
              <button
                key={n}
                className="option"
                onClick={async () => {
                  await logout();
                  N(i);
                }}
              >
                {n}
                {net === i && <Check />}
              </button>
            ))}
          {modal === "Connect wallet" && (
            <>
              <p>
                {networks[net]} ·{" "}
                {pool.ready
                  ? "Test funds only"
                  : "Sales offline. Connecting does not charge your wallet."}
              </p>
              <button disabled={!!status} className="option" onClick={connect}>
                <Wallet />
                {net ? "Browser wallet" : "Phantom"}
                <ChevronRight />
              </button>
              <button className="view" onClick={() => popup("Network")}>
                Switch network
              </button>
            </>
          )}
          {modal === "Wallet" && (
            <>
              <p>{addr}</p>
              <button className="option" onClick={logout}>
                Disconnect
              </button>
            </>
          )}
          {["Purchase pack", "Resume reveal"].includes(modal) && (
            <>
              <p>
                {pending || `${tiers[tier]} Pack · ${price} + network fees`}
              </p>
              <p>
                {pending
                  ? "Check this request without buying another pack."
                  : pool.ready
                    ? "Confirm on testnet. Failed Solana guard checks can incur up to 0.001 SOL bot tax."
                    : "Sales offline. No payment submitted."}
              </p>
              <button
                className="cta"
                disabled={!!status || !pool.ready}
                onClick={buy}
              >
                {pending ? "Retry reveal" : "Confirm purchase"}
              </button>
            </>
          )}
          {modal === "Featured cards" && samples.map(row)}
          {modal === "Card details" && (
            <>
              <img className="portrait" alt={card.name} src={card.image} />
              <h3>
                {card.name} #{card.id}
              </h3>
              <p style={{ color: colors[card.rank] }}>
                {rarity[card.rank]} · {card.network}
              </p>
              <p>{card.traits.join(" • ")}</p>
              {card.url && (
                <>
                  <a href={card.url} target="_blank" rel="noreferrer">
                    View on explorer <ExternalLink size={15} />
                  </a>
                  <input
                    placeholder="Recipient address"
                    value={to}
                    onChange={(e) => Z(e.target.value)}
                  />
                  <button
                    disabled={!to || !!status}
                    className="cta"
                    onClick={() =>
                      task(async () => {
                        B("Awaiting signature and confirmation…");
                        await adapter.current!.transfer(card, to);
                        O(await adapter.current!.listCards());
                        M("Transfer confirmed");
                      })
                    }
                  >
                    Transfer card
                  </button>
                </>
              )}
            </>
          )}
          {modal === "Preferences" && (
            <>
              <button className="option" onClick={() => R(!reduce)}>
                Reduced motion {reduce ? "On" : "Off"}
              </button>
              <button className="option" onClick={() => U(!muted)}>
                Sound {muted ? "Off" : "On"}
              </button>
              <button
                className="option"
                onClick={() =>
                  task(async () => {
                    const d = DeviceOrientationEvent as unknown as {
                      requestPermission?: () => Promise<string>;
                    };
                    if (
                      d.requestPermission &&
                      (await d.requestPermission()) !== "granted"
                    )
                      throw Error("Tilt permission denied");
                    M("Tilt enabled where supported");
                  })
                }
              >
                Enable phone tilt
              </button>
            </>
          )}
          {modal === "Drop odds" && (
            <>
              <p>
                {tiers[tier]} Pack ·{" "}
                {pool.ready ? "Testnet" : "Preview inventory"}
              </p>
              {rarity.map((r, i) => (
                <div className="option" key={r}>
                  <Gem rank={i} />
                  {r}
                  <b>{pool.counts[i].toLocaleString("en-US")} left</b>
                </div>
              ))}
              <button className="view" onClick={() => go("Odds & Fairness")}>
                <ShieldCheck size={17} />
                Odds & Fairness
              </button>
            </>
          )}
          {status && <p>{status}</p>}
          {err && <p role="alert">{err}</p>}
        </section>
      </dialog>
    </div>
  );
}
