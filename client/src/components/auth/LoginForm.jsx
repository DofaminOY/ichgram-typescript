import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { authApi } from "../../api/authApi";
import { ApiError } from "../../api/httpClient";
import { useAuth } from "../../hooks/useAuth";
import { PasswordField } from "../ui/PasswordField";
import logo from "../../assets/brand/ichgram-logo.webp";
import styles from "./LoginForm.module.css";

/** Отправляет данные входа на сервер, сохраняет сессию и открывает нужную страницу. */
export function LoginForm() {
    const { setSession } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [serverError, setServerError] = useState("");

    const {
        register,
        handleSubmit,
        setError,
        formState: { errors, isSubmitting },
    } = useForm({
        defaultValues: {
            identifier: "",
            password: "",
        },
    });

    /** Выполняет вход и возвращает пользователя на запрошенную страницу. */
    async function onSubmit(values) {
        setServerError("");

        try {
            const session = await authApi.login(values);

            setSession(session.user, session.token);

            const from = location.state?.from;
            const destination =
                typeof from?.pathname === "string" &&
                from.pathname.startsWith("/") &&
                !from.pathname.startsWith("//")
                    ? `${from.pathname}${from.search ?? ""}${from.hash ?? ""}`
                    : "/";

            navigate(destination, { replace: true });
        } catch (error) {
            if (error instanceof ApiError) {
                if (error.fields?.identifier) {
                    setError("identifier", {
                        type: "server",
                        message: error.fields.identifier,
                    });
                }

                if (error.fields?.password) {
                    setError("password", {
                        type: "server",
                        message: error.fields.password,
                    });
                }

                setServerError(error.message);
            } else {
                setServerError("Could not sign in. Please try again.");
            }
        }
    }

    return (
        <section className={styles.root} aria-labelledby="login-title">
            <h1 id="login-title" className={styles.srOnly}>
                Log in to ICHgram
            </h1>
            <img className={styles.logo} src={logo} alt="ICHgram" />

            <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
                <div className={styles.field}>
                    <label className={styles.srOnly} htmlFor="login-identifier">
                        Username or email
                    </label>
                    <input
                        id="login-identifier"
                        className={styles.input}
                        type="text"
                        placeholder="Username, or email"
                        autoComplete="username"
                        aria-invalid={Boolean(errors.identifier)}
                        aria-describedby={errors.identifier ? "login-identifier-error" : undefined}
                        {...register("identifier", {
                            required: "Enter your email or username",
                            maxLength: { value: 254, message: "Maximum 254 characters" },
                        })}
                    />
                    {errors.identifier && (
                        <p id="login-identifier-error" className={styles.error} role="alert">
                            {errors.identifier.message}
                        </p>
                    )}
                </div>
                <div className={styles.field}>
                    <label className={styles.srOnly} htmlFor="login-password">
                        Password
                    </label>
                    <PasswordField
                        id="login-password"
                        className={styles.input}
                        placeholder="Password"
                        autoComplete="current-password"
                        aria-invalid={Boolean(errors.password)}
                        aria-describedby={errors.password ? "login-password-error" : undefined}
                        {...register("password", { required: "Enter your password" })}
                    />
                    {errors.password && (
                        <p id="login-password-error" className={styles.error} role="alert">
                            {errors.password.message}
                        </p>
                    )}
                </div>
                {serverError && (
                    <p className={styles.formError} role="alert">
                        {serverError}
                    </p>
                )}
                <button className={styles.submit} type="submit" disabled={isSubmitting}>
                    {isSubmitting ? "Logging in..." : "Log in"}
                </button>
            </form>
            <div className={styles.separator} aria-hidden="true">
                <span>OR</span>
            </div>
            <div className={styles.links}>
                <Link to="/reset-password">Forgot password?</Link>
            </div>
        </section>
    );
}
