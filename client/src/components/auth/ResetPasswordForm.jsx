import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link } from "react-router";
import { authApi } from "../../api/authApi";
import lock from "../../assets/icons/reset-password-lock.svg";
import styles from "./ResetPasswordForm.module.css";

/** Отправляет запрос на восстановление доступа по email или username. */
export function ResetPasswordForm() {
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const {
        register,
        handleSubmit,
        control,
        formState: { isSubmitting, errors },
    } = useForm({ defaultValues: { identifier: "" } });
    const identifier = useWatch({ control, name: "identifier" });

    async function submit(values) {
        setMessage("");
        setError("");
        try {
            const result = await authApi.forgotPassword(values.identifier.trim());
            setMessage(result.message);
        } catch (failure) {
            setError(failure.message || "Could not request password recovery. Try again.");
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
                <form className={styles.form} onSubmit={handleSubmit(submit)} noValidate>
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
                    <button type="submit" disabled={!identifier.trim() || isSubmitting}>
                        {isSubmitting ? "Sending..." : "Reset your password"}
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
