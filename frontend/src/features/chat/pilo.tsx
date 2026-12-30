export function Pilo({ busy }: { busy: boolean }) {
  return (
    <div className="identity">
      <div className={"pilo" + (busy ? " thinking" : "")} aria-hidden="true">
        <div className="body">
          <i />
          <i />
        </div>
        <span className="ear" />
        <span className="antenna" />
      </div>
      <span className="name">
        <b />
        {busy ? "Pensando…" : "Pilo"}
      </span>
    </div>
  );
}
