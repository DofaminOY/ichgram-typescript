import home from "../../assets/icons/home.svg";
import homeFilled from "../../assets/icons/home-filled.svg";
import search from "../../assets/icons/search.svg";
import explore from "../../assets/icons/explore.svg";
import exploreFilled from "../../assets/icons/explore-filled.svg";
import messages from "../../assets/icons/messages.svg";
import heart from "../../assets/icons/heart.svg";
import create from "../../assets/icons/create.svg";
import comment from "../../assets/icons/comment.svg";
import more from "../../assets/icons/more.svg";
import postHeart from "../../assets/icons/post-heart.svg";
import postHeartFilled from "../../assets/icons/post-heart-filled.svg";
import styles from "./Icon.module.css";

// Один каталог исходных SVG из Figma для всех кнопок приложения.
const icons = Object.freeze({
    home,
    "home-filled": homeFilled,
    search,
    explore,
    "explore-filled": exploreFilled,
    messages,
    heart,
    create,
    comment,
    more,
    "post-heart": postHeart,
    "post-heart-filled": postHeartFilled,
});

/** Отображает неизменяемый SVG через CSS-mask и наследует currentColor. */
export function Icon({ name, size = 24, className = "" }) {
    const asset = icons[name];
    if (!asset) return null;

    return (
        <span
            aria-hidden="true"
            data-icon={name}
            className={[styles.icon, className].filter(Boolean).join(" ")}
            style={{
                "--icon-size": `${size}px`,
                "--icon-mask": `url("${asset}")`,
            }}
        />
    );
}
