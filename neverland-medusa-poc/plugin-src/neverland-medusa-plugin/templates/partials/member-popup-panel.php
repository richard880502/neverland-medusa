<?php
/**
 * Member trigger button + popup panel shell for
 * Neverland_Member_Popup_Widget.
 *
 * Expects `$is_logged_in` (bool) and `$account_url` in scope, plus —
 * only meaningful when `$is_logged_in` is false — `$redirect_to`/`$notice`/
 * `$notice_msg` for templates/partials/login-popup.php.
 *
 * Logged-in visitors get a plain link straight to the account page instead
 * of a popup trigger: full account management (order history, addresses)
 * intentionally stays on /my-account/, this popup is login/register only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<div class="nvmd-member-popup-trigger">
	<?php if ( $is_logged_in ) : ?>
		<a href="<?php echo esc_url( $account_url ); ?>" class="nvmd-member-popup-trigger__button" aria-label="<?php esc_attr_e( '會員中心', 'neverland-medusa' ); ?>">
			<?php echo oceanwp_icon( 'user', false ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
		</a>
	<?php else : ?>
		<button type="button" class="nvmd-member-popup-trigger__button" data-nvmd-panel-open="nvmd-member-popup" aria-label="<?php esc_attr_e( '會員中心', 'neverland-medusa' ); ?>">
			<?php echo oceanwp_icon( 'user', false ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
		</button>
	<?php endif; ?>
</div>

<?php if ( ! $is_logged_in ) : ?>
	<div id="nvmd-member-popup" class="nvmd-panel nvmd-member-popup" aria-hidden="true">
		<div class="nvmd-panel__overlay"></div>
		<div class="nvmd-panel__content-wrap">
			<div class="nvmd-panel__header">
				<h2 class="nvmd-panel__title"><?php esc_html_e( '登入或建立會員', 'neverland-medusa' ); ?></h2>
				<button type="button" class="nvmd-panel__close" aria-label="<?php esc_attr_e( '關閉', 'neverland-medusa' ); ?>">&times;</button>
			</div>
			<div class="nvmd-panel__body">
				<p class="nvmd-member-intro">歡迎回到 Neverland，收藏你的日常風格。</p>
				<?php include NEVERLAND_MEDUSA_PATH . 'templates/partials/login-popup.php'; ?>
				<nav class="nvmd-member-links" aria-label="會員快捷連結">
					<a href="<?php echo esc_url( $account_url ); ?>">我的訂單 <span aria-hidden="true">↗</span></a>
					<a href="<?php echo esc_url( $account_url . '#nvmd-profile' ); ?>">個人資料 <span aria-hidden="true">↗</span></a>
				</nav>
			</div>
		</div>
	</div>
<?php endif; ?>
