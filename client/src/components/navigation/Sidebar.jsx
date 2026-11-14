import { NavLink } from "react-router";
import styles from "./Sidebar.module.css";
/** Показывает полное и сокращённое название пункта навигации. */
function NavLabel({ full, short }) {
    return <><span className={styles.full}>{full}</span><span className={styles.short} aria-hidden="true">{short}</span></>;
}
/** Отображает боковую навигацию приложения и передаёт действия в макет. */
export function Sidebar({ onSearch, onNotifications, onCreate }) {
    return (<aside className={styles.sidebar} aria-label="Primary navigation">
        <div className={styles.logo}>ICHgram</div>
        <nav className={styles.nav}>
            <NavLink to="/" end className={({ isActive }) => isActive ? styles.active : styles.item} aria-label="Home"><NavLabel full="Home" short="H" /></NavLink>
            <button type="button" className={styles.item} onClick={onSearch} aria-label="Search"><NavLabel full="Search" short="S" /></button>
            <NavLink to="/explore" className={({ isActive }) => isActive ? styles.active : styles.item} aria-label="Explore"><NavLabel full="Explore" short="E" /></NavLink>
            <NavLink to="/messages" className={({ isActive }) => isActive ? styles.active : styles.item} aria-label="Messages"><NavLabel full="Messages" short="M" /></NavLink>
            <button type="button" className={styles.item} onClick={onNotifications} aria-label="Notifications"><NavLabel full="Notifications" short="N" /></button>
            <button type="button" className={styles.item} onClick={onCreate} aria-label="Create post"><NavLabel full="Create" short="C" /></button>
            <NavLink to="/profile/me" className={({ isActive }) => isActive ? styles.active : styles.item} aria-label="Profile"><NavLabel full="Profile" short="P" /></NavLink>
        </nav>
    </aside>);
}
