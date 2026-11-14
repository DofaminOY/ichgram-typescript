import { NavLink } from "react-router";
import styles from "./MobileNavigation.module.css";
/** Отображает навигацию для небольших экранов. */
export function MobileNavigation({ onSearch, onNotifications, onCreate }) {
    return (<nav className={styles.nav} aria-label="Mobile navigation">
        <NavLink to="/">Home</NavLink>
        <button type="button" onClick={onSearch}>Search</button>
        <NavLink to="/explore">Explore</NavLink>
        <NavLink to="/messages">Messages</NavLink>
        <NavLink to="/profile/me">Profile</NavLink>
        <button type="button" onClick={onNotifications}>Alerts</button>
        <button type="button" onClick={onCreate}>Create</button>
    </nav>);
}
