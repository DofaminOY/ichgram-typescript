import { NavLink } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import styles from "./MobileNavigation.module.css";

/** Сохраняет доступное название при отображении только иконки. */
function MobileLink({ to, label, icon, selectedIcon = icon, end = false, children }) {
    return (
        <NavLink
            to={to}
            end={end}
            aria-label={label}
            className={({ isActive }) => isActive ? styles.active : styles.item}
        >
            {({ isActive }) => children || <Icon name={isActive ? selectedIcon : icon} />}
        </NavLink>
    );
}

/** Показывает мобильную навигацию с теми же SVG и без текстовых заглушек. */
export function MobileNavigation({ onSearch, onNotifications, onCreate }) {
    const { user } = useAuth();

    return (
        <nav className={styles.nav} aria-label="Mobile navigation">
            <MobileLink to="/" end label="Home" icon="home" selectedIcon="home-filled" />
            <button type="button" className={styles.item} onClick={onSearch} aria-label="Search">
                <Icon name="search" />
            </button>
            <MobileLink to="/explore" label="Explore" icon="explore" selectedIcon="explore-filled" />
            <MobileLink to="/messages" label="Messages" icon="messages" />
            <button type="button" className={styles.item} onClick={onNotifications} aria-label="Notifications">
                <Icon name="heart" />
            </button>
            <button type="button" className={styles.item} onClick={onCreate} aria-label="Create post">
                <Icon name="create" />
            </button>
            <MobileLink to="/profile/me" label="Profile">
                <Avatar src={user?.profileImage} username={user?.username} size={24} decorative />
            </MobileLink>
        </nav>
    );
}
