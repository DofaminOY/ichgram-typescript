import styles from "./ProfileStats.module.css";

/** Отображает счётчики, полученные от сервера, без демонстрационных чисел. */
export function ProfileStats({ counts, onSelect }) {
    const items = [
        { label: "posts", value: counts?.posts ?? 0 },
        { label: "followers", value: counts?.followers ?? 0 },
        { label: "following", value: counts?.following ?? 0 },
    ];

    return (
        <dl className={styles.root} aria-label="Profile statistics">
            {items.map(({ label, value }) => (
                <div key={label} className={styles.item}>
                    <dt className={styles.label}>{label}</dt>
                    <dd className={styles.value}>{new Intl.NumberFormat("en-US").format(value)}</dd>
                    {onSelect && label !== "posts" && (
                        <button
                            type="button"
                            className={styles.hit}
                            onClick={() => onSelect(label)}
                            aria-label={`View ${label}`}
                        />
                    )}
                </div>
            ))}
        </dl>
    );
}
