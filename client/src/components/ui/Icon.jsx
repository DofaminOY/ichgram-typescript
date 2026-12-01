import home from "../../assets/icons/home.svg";
import homeFilled from "../../assets/icons/home-filled.svg";
import search from "../../assets/icons/search.svg";
import searchFilled from "../../assets/icons/search-filled.svg";
import explore from "../../assets/icons/explore.svg";
import exploreFilled from "../../assets/icons/explore-filled.svg";
import messages from "../../assets/icons/messages.svg";
import messagesFilled from "../../assets/icons/messages-filled.svg";
import heart from "../../assets/icons/heart.svg";
import heartFilled from "../../assets/icons/heart-filled.svg";
import create from "../../assets/icons/create.svg";
import comment from "../../assets/icons/comment.svg";
import more from "../../assets/icons/more.svg";
import logout from "../../assets/icons/logout.svg";
import postHeart from "../../assets/icons/post-heart.svg";
import postHeartFilled from "../../assets/icons/post-heart-filled.svg";
import emoji from "../../assets/icons/emoji.svg";
import websiteLink from "../../assets/icons/website-link.svg";
import searchClear from "../../assets/icons/search-clear.png";
import styles from "./Icon.module.css";

// Один каталог исходных SVG из Figma для всех кнопок приложения.
const icons = Object.freeze({
    home,
    "home-filled": homeFilled,
    search,
    "search-filled": searchFilled,
    explore,
    "explore-filled": exploreFilled,
    messages,
    heart,
    "heart-filled": heartFilled,
    create,
    comment,
    more,
    logout,
    "post-heart": postHeart,
    "post-heart-filled": postHeartFilled,
    emoji,
    "website-link": websiteLink,
});

// Цветные ресурсы не превращаем в маску: белый знак Messenger исчезнет.
const imageIcons = Object.freeze({
    "messages-filled": messagesFilled,
    "search-clear": searchClear,
});

/** Монохромные SVG наследуют currentColor; многоцветные сохраняют оригинал. */
export function Icon({ name, size = 24, className = "" }) {
    const image = Object.hasOwn(imageIcons, name) ? imageIcons[name] : null;
    if (image) {
        return (
            <img
                alt=""
                aria-hidden="true"
                data-icon={name}
                src={image}
                className={[styles.image, className].filter(Boolean).join(" ")}
                width={size}
                height={size}
            />
        );
    }

    const asset = Object.hasOwn(icons, name) ? icons[name] : null;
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
