import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link } from "react-router";
import { authApi } from "../../api/authApi";
import lock from "../../assets/icons/reset-password-lock.svg";
import styles from "./ResetPasswordForm.module.css";

const RESEND_SECONDS = 60;

/** Отправляет запрос на восстановление доступа по email или username. */
export function ResetPasswordForm() {
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [retryUntil, setRetryUntil] = useState(0);
    const [remainingSeconds, setRemainingSeconds] = useState(0);
    const {
        register,
        handleSubmit,
        control,
        formState: { isSubmitting, errors },
    } = useForm({ defaultValues: { identifier: "" } });
    const identifier = useWatch({ control, name: "identifier" });

    useEffect(() => {
        if (!retryUntil) return;
        // Абсолютное время учитывает задержки таймера в фоновой вкладке.
        const timer = setInterval(() => {
            const seconds = Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000));
            setRemainingSeconds(seconds);
            if (seconds === 0) clearInterval(timer);
        }, 250);
        return () => clearInterval(timer);
    }, [retryUntil]);

    function startCooldown(seconds) {
        setRemainingSeconds(seconds);
        setRetryUntil(Date.now() + seconds * 1000);
    }

    async function submit(values) {
        if (Date.now() < retryUntil) return;
        setMessage("");
        setError("");
        try {
            const result = await authApi.forgotPassword(values.identifier.trim());
            setMessage(result.message);
            // Одинаковое ожидание для известных и неизвестных аккаунтов.
            startCooldown(RESEND_SECONDS);
        } catch (failure) {
            setError(failure.message || "Could not request password recovery. Try again.");
            if (failure.status === 429) {
                const seconds = failure.retryAfterSeconds;
                startCooldown(
                    Number.isSafeInteger(seconds) && seconds > 0 ? seconds : RESEND_SECONDS,
                );
            }
        }
    }

    return (
        <section className={styles.root} aria-labelledby="reset-heading">
            <div className={styles.body}>
                <img className={styles.lock} src={lock} alt="" width="96" height="96" />
                <h1 id="reset-heading">Trouble logging in?</h1>
                <p className={styles.description}>
                    Enter your email or username and we&apos;ll send you a link to get back into
                    your account.
                </p>
                <form
                    className={styles.form}
                    onSubmit={(event) => handleSubmit(submit)(event)}
                    noValidate
                >
                    <label className={styles.srOnly} htmlFor="reset-identifier">
                        Email or Username
                    </label>
                    <input
                        id="reset-identifier"
                        placeholder="Email or Username"
                        autoComplete="username"
                        maxLength={254}
                        aria-invalid={Boolean(errors.identifier)}
                        aria-describedby={errors.identifier ? "reset-error" : undefined}
                        {...register("identifier", {
                            validate: (value) =>
                                Boolean(value.trim()) || "Enter your email or username",
                        })}
                    />
                    {errors.identifier && (
                        <p id="reset-error" role="alert" className={styles.error}>
                            {errors.identifier.message}
                        </p>
                    )}
                    <button
                        type="submit"
                        disabled={!identifier.trim() || isSubmitting || remainingSeconds > 0}
                    >
                        {isSubmitting
                            ? "Sending..."
                            : remainingSeconds > 0
                              ? `Resend in ${remainingSeconds}s`
                              : "Reset your password"}
                    </button>
                </form>
                {message && (
                    <p role="status" className={styles.notice}>
                        {message}
                    </p>
                )}
                {error && (
                    <p role="alert" className={styles.error}>
                        {error}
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
