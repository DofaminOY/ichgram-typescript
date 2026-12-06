import { useState } from "react";
import styles from "./PasswordField.module.css";

/** Показывает или скрывает пароль, сохраняя исходные свойства поля. */
export function PasswordField({ className = "", visibilityLabel = "password", ref, ...props }) {
    const [showPassword, setShowPassword] = useState(false);

    return (
        <div className={styles.field}>
            <input
                {...props}
                ref={ref}
                className={[className, styles.input].filter(Boolean).join(" ")}
                type={showPassword ? "text" : "password"}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
            />
            <button
                type="button"
                className={styles.toggle}
                onClick={() => setShowPassword((previous) => !previous)}
                aria-label={`${showPassword ? "Hide" : "Show"} ${visibilityLabel}`}
                aria-controls={props.id}
                disabled={props.disabled}
            >
                <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                >
                    {showPassword ? (
                        <>
                            <path d="M3 3l18 18" />
                            <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                            <path d="M9.8 5.3A10.7 10.7 0 0 1 12 5c5 0 8.5 4 10 7a15 15 0 0 1-3.1 3.9" />
                            <path d="M6.2 6.2C4.4 7.5 3 9.5 2 12c1.5 3 5 7 10 7a10.7 10.7 0 0 0 4.1-.8" />
                        </>
                    ) : (
                        <>
                            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                            <circle cx="12" cy="12" r="3" />
                        </>
                    )}
                </svg>
            </button>
        </div>
    );
}
