import styles from "./FeatureNotice.module.css";
/** Показывает пояснение о временно недоступной функции. */
export function FeatureNotice({ title, description }) {
    return (
        <section className={styles.notice}>
            <h1>{title}</h1>
            <p>{description}</p>
        </section>
    );
}
