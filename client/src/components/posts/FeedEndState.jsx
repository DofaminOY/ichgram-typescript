import checkImage from "../../assets/feed-end-check.png";
import styles from "./FeedEndState.module.css";

/** Показывает завершение загруженной ленты, если больше публикаций нет. */
export function FeedEndState() {
    return (
        <div className={styles.root}>
            <img className={styles.icon} src={checkImage} alt="" />
            <p className={styles.title}>You've seen all the updates</p>
            <p className={styles.subtitle}>You have viewed all new publications</p>
        </div>
    );
}
