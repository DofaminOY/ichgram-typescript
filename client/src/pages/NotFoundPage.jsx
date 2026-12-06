import { Link } from "react-router";
import authPhones from "../assets/images/auth-phones.webp";
import styles from "./NotFoundPage.module.css";

/** Показывает страницу 404 по макету; гостю предлагает перейти к авторизации. */
export function NotFoundPage({ guest = false }) {
    return (
        <section className={styles.page} aria-labelledby="not-found-title">
            <img className={styles.phones} src={authPhones} alt="" />
            <div className={styles.copy}>
                <h1 id="not-found-title" className={styles.title}>
                    Oops! Page Not Found (404 Error)
                </h1>
                <div className={styles.description}>
                    <p>
                        We&apos;re sorry, but the page you&apos;re looking for doesn&apos;t seem to
                        exist.
                    </p>
                    <p>If you typed the URL manually, please double-check the spelling.</p>
                    <p>If you clicked on a link, it may be outdated or broken.</p>
                </div>
                {guest && (
                    <Link className={styles.loginLink} to="/login">
                        Back to login
                    </Link>
                )}
            </div>
        </section>
    );
}
