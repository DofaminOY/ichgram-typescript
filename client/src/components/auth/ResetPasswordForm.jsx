import { useState } from "react";
import { Link } from "react-router";
import styles from "./ResetPasswordForm.module.css";

/** Отображает восстановление доступа без ложного сообщения об отправке письма. */
export function ResetPasswordForm() {
    const [identifier, setIdentifier] = useState("");
    const [message, setMessage] = useState("");
    function submit(event) {
        event.preventDefault();
        if (!identifier.trim()) return;
        setMessage("Password recovery by email is not available yet. No email has been sent.");
    }
    return (
        <section className={styles.root} aria-labelledby="reset-heading">
            <div className={styles.body}>
                <svg
                    className={styles.lock}
                    width="96"
                    height="96"
                    viewBox="0 0 96 96"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                >
                    <circle cx="48" cy="48" r="47" />
                    <rect x="30" y="41" width="36" height="30" rx="5" />
                    <path d="M38 41v-9a10 10 0 0 1 20 0v9" strokeLinecap="round" />
                </svg>
                <h1 id="reset-heading">Trouble logging in?</h1>
                <p className={styles.description}>
                    Enter your email or username and we'll send you a link to get back into your
                    account once password recovery is available.
                </p>
                <form className={styles.form} onSubmit={submit}>
                    <label className={styles.srOnly} htmlFor="reset-identifier">
                        Email or Username
                    </label>
                    <input
                        id="reset-identifier"
                        placeholder="Email or Username"
                        autoComplete="username"
                        required
                        maxLength={254}
                        value={identifier}
                        onChange={(event) => {
                            setIdentifier(event.target.value);
                            setMessage("");
                        }}
                    />
                    <button type="submit" disabled={!identifier.trim()}>
                        Reset your password
                    </button>
                </form>
                {message && (
                    <p role="status" className={styles.notice}>
                        {message}
                    </p>
                )}
                <div className={styles.divider}>
                    <span>OR</span>
                </div>
                <Link className={styles.create} to="/register">
                    Create new account
                </Link>
            </div>
            <Link className={styles.back} to="/login">
                Back to login
            </Link>
        </section>
    );
}
