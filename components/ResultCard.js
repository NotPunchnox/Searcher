import { faviconFor } from "@/lib/favicon.js";

export default function ResultCard({ item }) {
  const fields = Object.entries(item.fields || {}).filter(
    ([, v]) => v !== null && v !== undefined && v !== ""
  );

  const photo = item.avatar || null;
  const icon = photo || faviconFor(item.url);

  return (
    <div className="card">
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={`avatar ${photo ? "" : "favicon"}`}
          src={icon}
          alt=""
          onError={(e) => {
            e.currentTarget.style.visibility = "hidden";
          }}
        />
      ) : null}
      <div className="body">
        <p className="title">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {item.title}
            </a>
          ) : (
            item.title
          )}
        </p>
        {item.subtitle ? <p className="subtitle">{item.subtitle}</p> : null}
        {fields.length > 0 ? (
          <div className="fields">
            {fields.map(([k, v]) => (
              <div className="row" key={k} style={{ display: "contents" }}>
                <span className="k">{k}</span>
                <span className="v">{String(v)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <span className={`badge ${item.confidence}`}>{item.confidence}</span>
    </div>
  );
}
