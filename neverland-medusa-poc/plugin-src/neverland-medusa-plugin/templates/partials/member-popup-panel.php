<?php
/** Cache-neutral member panel; current session is loaded on each open. */
if ( ! defined( 'ABSPATH' ) ) exit;
?>
<div class="nvmd-member-popup-trigger">
 <button type="button" class="nvmd-member-popup-trigger__button" data-nvmd-panel-open="nvmd-member-popup" aria-label="會員中心"><?php echo oceanwp_icon( 'user', false ); ?></button>
</div>
<div id="nvmd-member-popup" class="nvmd-panel nvmd-member-popup" aria-hidden="true" data-member-endpoint="<?php echo esc_url( admin_url( 'admin-ajax.php?action=nvmd_member_panel' ) ); ?>">
 <div class="nvmd-panel__overlay"></div>
 <div class="nvmd-panel__content-wrap">
  <div class="nvmd-panel__header"><h2 class="nvmd-panel__title">會員中心</h2><button type="button" class="nvmd-panel__close" aria-label="關閉">&times;</button></div>
  <div class="nvmd-panel__body"><p role="status">正在確認會員狀態…</p></div>
 </div>
</div>
