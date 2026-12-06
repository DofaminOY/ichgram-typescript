import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { authApi } from "../../api/authApi";
import { useAuth } from "../../hooks/useAuth";
import { PasswordField } from "../ui/PasswordField";
import lock from "../../assets/icons/reset-password-lock.svg";
import styles from "./ResetPasswordForm.module.css";

/** Проверяет новый пароль, не сохраняя токен в localStorage или cookie. */
export function NewPasswordForm() {
    const { hash, state } = useLocation();
    const { recheckSession } = useAuth();
    const navigate = useNavigate();
    const token = new URLSearchParams(hash.slice(1)).get("token") ?? "";
    const success = state?.passwordReset === true;
    const [error, setError] = useState("");
    const [invalid, setInvalid] = useState(false);
    const {
        register,
        handleSubmit,
        getValues,
        reset,
        formState: { isSubmitting, errors },
    } = useForm({ defaultValues: { password: "", confirm: "" } });
    const validToken = /^[a-f0-9]{64}$/.test(token) && !invalid;

    async function submit({ password }) {
        setError("");
        try {
            await authApi.resetPassword(token, password);
            reset();
            navigate("/reset-password/new", { replace: true, state: { passwordReset: true } });
            recheckSession();
        } catch (failure) {
            if (failure.code === "INVALID_RESET_TOKEN") setInvalid(true);
            else setError(failure.message || "Could not reset your password. Try again.");
        }
    }

    return (
        <section className={styles.root} aria-labelledby="new-password-heading">
            <div className={styles.body}>
                <img className={styles.lock} src={lock} alt="" width="96" height="96" />
                <h1 id="new-password-heading">
                    {success
                        ? "Password changed"
                        : validToken
                          ? "Create a new password"
                          : "Invalid or expired link"}
                </h1>
                {success ? (
                    <p role="status" className={styles.description}>
                        Your password has been changed. Sign in with your new password.
                    </p>
                ) : !validToken ? (
                    <>
                        <p role="alert" className={styles.description}>
                            This link is invalid or has expired.
                        </p>
                        <Link className={styles.create} to="/reset-password">
                            Request a new link
                        </Link>
                    </>
                ) : (
                    <>
                        <p className={styles.description}>
                            Choose a new password to get back into your account.
                        </p>
                        <form className={styles.form} onSubmit={handleSubmit(submit)} noValidate>
                            <label className={styles.srOnly} htmlFor="new-password">
                                New password
                            </label>
                            <PasswordField
                                id="new-password"
                                visibilityLabel="new password"
                                autoComplete="new-password"
                                placeholder="New password"
                                aria-invalid={Boolean(errors.password)}
                                aria-describedby={
                                    errors.password ? "new-password-error" : undefined
                                }
                                {...register("password", {
                                    validate: (value) => {
                                        const bytes = new TextEncoder().encode(value).length;
                                        return (
                                            (bytes >= 8 && bytes <= 72) ||
                                            "Password must contain 8-72 UTF-8 bytes"
                                        );
                                    },
                                })}
                            />
                            {errors.password && (
                                <p id="new-password-error" role="alert" className={styles.error}>
                                    {errors.password.message}
                                </p>
                            )}
                            <label className={styles.srOnly} htmlFor="confirm-password">
                                Confirm password
                            </label>
                            <PasswordField
                                id="confirm-password"
                                visibilityLabel="confirm password"
                                autoComplete="new-password"
                                placeholder="Confirm password"
                                aria-invalid={Boolean(errors.confirm)}
                                aria-describedby={
                                    errors.confirm ? "confirm-password-error" : undefined
                                }
                                {...register("confirm", {
                                    validate: (value) =>
                                        (value.length > 0 && value === getValues("password")) ||
                                        "Passwords must match",
                                })}
                            />
                            {errors.confirm && (
                                <p
                                    id="confirm-password-error"
                                    role="alert"
                                    className={styles.error}
                                >
                                    {errors.confirm.message}
                                </p>
                            )}
                            <button type="submit" disabled={isSubmitting}>
                                {isSubmitting ? "Saving..." : "Save new password"}
                            </button>
                        </form>
                        {error && (
                            <p role="alert" className={styles.error}>
                                {error}
                            </p>
                        )}
                        <Link
                            className={`${styles.create} ${styles.secondary}`}
                            to="/reset-password"
                        >
                            Request a new link
                        </Link>
                    </>
                )}
            </div>
            <Link className={styles.back} to="/login">
                Back to login
            </Link>
        </section>
    );
}
