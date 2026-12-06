import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { authApi } from "../../api/authApi";
import { ApiError } from "../../api/httpClient";
import { useAuth } from "../../hooks/useAuth";
import { PasswordField } from "../ui/PasswordField";
import logo from "../../assets/brand/ichgram-logo.webp";
import styles from "./RegisterForm.module.css";

/** Регистрирует пользователя, показывает ошибки полей и сохраняет новую сессию. */
export function RegisterForm() {
    const { setSession } = useAuth();
    const navigate = useNavigate();
    const [serverError, setServerError] = useState("");

    const {
        register,
        handleSubmit,
        setError,
        formState: { errors, isSubmitting },
    } = useForm({
        defaultValues: {
            email: "",
            fullName: "",
            username: "",
            password: "",
        },
    });

    /** Отправляет форму на API и привязывает серверные ошибки к нужным полям. */
    async function onSubmit(values) {
        setServerError("");

        try {
            const session = await authApi.register(values);

            setSession(session.user, session.token);
            navigate("/", { replace: true });
        } catch (error) {
            if (!(error instanceof ApiError)) {
                setServerError("Could not sign up. Please try again.");
                return;
            }

            let hasFieldErrors = false;

            for (const name of ["email", "fullName", "username", "password"]) {
                const message = error.fields?.[name];

                if (typeof message === "string") {
                    setError(name, { type: "server", message });
                    hasFieldErrors = true;
                }
            }

            if (!hasFieldErrors) {
                setServerError(error.message);
            }
        }
    }

    return (
        <section className={styles.root} aria-labelledby="register-title">
            <h1 id="register-title" className={styles.srOnly}>
                Sign up for ICHgram
            </h1>
            <img className={styles.brand} src={logo} alt="ICHgram" />

            <p className={styles.intro}>Sign up to see photos and videos from your friends.</p>

            <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
                <div className={styles.field}>
                    <label className={styles.srOnly} htmlFor="register-email">
                        Email
                    </label>

                    <input
                        id="register-email"
                        type="email"
                        placeholder="Email"
                        autoComplete="email"
                        className={styles.input}
                        aria-invalid={Boolean(errors.email)}
                        aria-describedby={errors.email ? "register-email-error" : undefined}
                        {...register("email", {
                            required: "Enter your email",
                            validate: (value) => {
                                const email = value.trim();

                                return (
                                    (email.length <= 254 &&
                                        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
                                    "Enter a valid email"
                                );
                            },
                        })}
                    />

                    {errors.email && (
                        <p id="register-email-error" role="alert" className={styles.error}>
                            {errors.email.message}
                        </p>
                    )}
                </div>

                <div className={styles.field}>
                    <label className={styles.srOnly} htmlFor="register-full-name">
                        Full Name
                    </label>

                    <input
                        id="register-full-name"
                        type="text"
                        placeholder="Full Name"
                        autoComplete="name"
                        className={styles.input}
                        aria-invalid={Boolean(errors.fullName)}
                        aria-describedby={errors.fullName ? "register-full-name-error" : undefined}
                        {...register("fullName", {
                            validate: (value) => {
                                const length = Array.from(value.trim()).length;

                                return (
                                    (length >= 1 && length <= 80) ||
                                    "Full name must contain 1–80 characters"
                                );
                            },
                        })}
                    />

                    {errors.fullName && (
                        <p id="register-full-name-error" role="alert" className={styles.error}>
                            {errors.fullName.message}
                        </p>
                    )}
                </div>

                <div className={styles.field}>
                    <label className={styles.srOnly} htmlFor="register-username">
                        Username
                    </label>

                    <input
                        id="register-username"
                        type="text"
                        placeholder="Username"
                        autoComplete="username"
                        className={styles.input}
                        aria-invalid={Boolean(errors.username)}
                        aria-describedby={errors.username ? "register-username-error" : undefined}
                        {...register("username", {
                            validate: (value) =>
                                /^[a-zA-Z0-9._]{3,30}$/.test(value.trim()) ||
                                "Username must contain 3–30 letters, digits, dots or underscores",
                        })}
                    />

                    {errors.username && (
                        <p id="register-username-error" role="alert" className={styles.error}>
                            {errors.username.message}
                        </p>
                    )}
                </div>

                <div className={styles.field}>
                    <label className={styles.srOnly} htmlFor="register-password">
                        Password
                    </label>

                    <PasswordField
                        id="register-password"
                        placeholder="Password"
                        autoComplete="new-password"
                        className={styles.input}
                        aria-invalid={Boolean(errors.password)}
                        aria-describedby={errors.password ? "register-password-error" : undefined}
                        {...register("password", {
                            validate: (value) => {
                                const bytes = new TextEncoder().encode(value).length;

                                return (
                                    (bytes >= 8 && bytes <= 72) ||
                                    "Password must contain 8–72 UTF-8 bytes"
                                );
                            },
                        })}
                    />

                    {errors.password && (
                        <p id="register-password-error" role="alert" className={styles.error}>
                            {errors.password.message}
                        </p>
                    )}
                </div>

                <p className={styles.notice}>
                    People who use our service may have uploaded your contact information to
                    Instagram.
                    <span className={styles.policyName}> Learn More</span>
                </p>
                <p className={styles.notice}>
                    By signing up, you agree to our <span className={styles.policyName}>Terms</span>
                    ,<span className={styles.policyName}> Privacy Policy</span> and
                    <span className={styles.policyName}> Cookies Policy</span>.
                </p>
                {serverError && (
                    <p className={styles.formError} role="alert">
                        {serverError}
                    </p>
                )}

                <button type="submit" className={styles.submit} disabled={isSubmitting}>
                    {isSubmitting ? "Signing up..." : "Sign up"}
                </button>
            </form>
        </section>
    );
}
