//! Risk Desk registry: one `RiskParams` account per collateral mint, written by the
//! publisher key and read by lenders such as Vanna.
//!
//! Lenders read the account directly (seeds `["params", mint]`) or call the `check_*`
//! instructions by CPI, which fail when a loan, deposit or liquidation breaks the
//! published parameters.

use anchor_lang::prelude::*;
use anchor_spl::token_interface::Mint;

declare_id!("4csoRiAHbF6o6wWPgCjyk5zrzqqbfNNPoyfc93poTvfi");

/// 100% in basis points.
pub const BPS: u64 = 10_000;
/// Highest liquidation threshold the registry accepts.
pub const MAX_THRESHOLD_BPS: u16 = 9_500;
/// Highest liquidation bonus the registry accepts.
pub const MAX_BONUS_BPS: u16 = 3_000;
/// How far ahead of the cluster clock a parameter set's `as_of` may be (clock drift).
pub const MAX_CLOCK_SKEW_SECS: i64 = 300;

pub const CONFIG_SEED: &[u8] = b"config";
pub const PARAMS_SEED: &[u8] = b"params";

#[program]
pub mod risk_registry {
    use super::*;

    /// Create the registry's config. Only the program's upgrade authority can, so nobody
    /// can claim the registry between deploy and setup.
    pub fn initialize(ctx: Context<Initialize>, publisher: Pubkey) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.publisher = publisher;
        config.bump = ctx.bumps.config;
        emit!(ConfigChanged { admin: config.admin, publisher });
        Ok(())
    }

    /// Hand the publisher role to another key (a multisig later).
    pub fn set_publisher(ctx: Context<AdminOnly>, publisher: Pubkey) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.publisher = publisher;
        emit!(ConfigChanged { admin: config.admin, publisher });
        Ok(())
    }

    /// Hand the admin role to another key (a multisig later).
    pub fn set_admin(ctx: Context<AdminOnly>, admin: Pubkey) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.admin = admin;
        emit!(ConfigChanged { admin, publisher: config.publisher });
        Ok(())
    }

    /// Write a mint's parameters, creating its account on first use. Rejects sets that
    /// are unsafe on their face and sets older than the one stored.
    pub fn upsert_params(ctx: Context<UpsertParams>, input: ParamsInput) -> Result<()> {
        input.validate()?;
        let now = Clock::get()?;
        require!(input.as_of <= now.unix_timestamp + MAX_CLOCK_SKEW_SECS, RegistryError::FromTheFuture);

        let params = &mut ctx.accounts.params;
        let is_new = params.mint == Pubkey::default();
        require!(is_new || input.as_of > params.as_of, RegistryError::OutOfOrder);

        params.mint = ctx.accounts.mint.key();
        params.listable = input.listable;
        params.ltv_bps = input.ltv_bps;
        params.liq_threshold_bps = input.liq_threshold_bps;
        params.liq_bonus_bps = input.liq_bonus_bps;
        params.supply_cap = input.supply_cap;
        params.inputs_hash = input.inputs_hash;
        params.model_version = input.model_version;
        params.as_of = input.as_of;
        params.updated_at = now.unix_timestamp;
        params.updated_slot = now.slot;
        params.sequence = params.sequence.checked_add(1).ok_or(RegistryError::Overflow)?;
        params.bump = ctx.bumps.params;

        emit!(ParamsUpdated {
            mint: params.mint,
            listable: params.listable,
            ltv_bps: params.ltv_bps,
            liq_threshold_bps: params.liq_threshold_bps,
            liq_bonus_bps: params.liq_bonus_bps,
            supply_cap: params.supply_cap,
            inputs_hash: params.inputs_hash,
            as_of: params.as_of,
            sequence: params.sequence,
        });
        Ok(())
    }

    /// Fails unless a loan of `debt_value` against `collateral_value` (same units, e.g. USD
    /// with 6 decimals) is within max LTV, the mint is listable, and the parameters are no
    /// older than `max_age_secs`.
    pub fn check_loan(ctx: Context<ReadParams>, collateral_value: u64, debt_value: u64, max_age_secs: i64) -> Result<()> {
        let p = &ctx.accounts.params;
        p.require_fresh(max_age_secs)?;
        require!(p.listable, RegistryError::NotListable);
        require!(
            (debt_value as u128) * (BPS as u128) <= (collateral_value as u128) * (p.ltv_bps as u128),
            RegistryError::OverMaxLtv
        );
        Ok(())
    }

    /// Fails unless the position may be liquidated: debt has reached the liquidation threshold.
    /// Works for mints that are no longer listable, so existing positions can still be closed.
    pub fn check_liquidatable(ctx: Context<ReadParams>, collateral_value: u64, debt_value: u64, max_age_secs: i64) -> Result<()> {
        let p = &ctx.accounts.params;
        p.require_fresh(max_age_secs)?;
        require!(
            (debt_value as u128) * (BPS as u128) >= (collateral_value as u128) * (p.liq_threshold_bps as u128),
            RegistryError::Healthy
        );
        Ok(())
    }

    /// Fails unless total supply of the mint after a deposit (base units) is within the cap.
    pub fn check_deposit(ctx: Context<ReadParams>, total_supply_after: u64, max_age_secs: i64) -> Result<()> {
        let p = &ctx.accounts.params;
        p.require_fresh(max_age_secs)?;
        require!(p.listable, RegistryError::NotListable);
        require!(total_supply_after <= p.supply_cap, RegistryError::OverSupplyCap);
        Ok(())
    }
}

// ---------------------------------------------------------------------------------------
// Accounts

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub publisher: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct RiskParams {
    pub mint: Pubkey,
    /// False: no new loans or deposits. Threshold and bonus still apply to open positions.
    pub listable: bool,
    pub ltv_bps: u16,
    pub liq_threshold_bps: u16,
    pub liq_bonus_bps: u16,
    /// Max total supply of the mint as collateral, in its base units.
    pub supply_cap: u64,
    /// SHA-256 of the inputs behind this set (Risk Desk's `snapshots.inputs_hash`).
    pub inputs_hash: [u8; 32],
    /// Model version, ASCII, zero-padded (e.g. "rd-0.1.0").
    pub model_version: [u8; 16],
    /// Unix time the set was computed for.
    pub as_of: i64,
    /// Unix time and slot it was written onchain.
    pub updated_at: i64,
    pub updated_slot: u64,
    /// Number of times this mint's parameters have been written.
    pub sequence: u64,
    pub bump: u8,
}

impl RiskParams {
    fn require_fresh(&self, max_age_secs: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(now.saturating_sub(self.as_of) <= max_age_secs, RegistryError::Stale);
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct ParamsInput {
    pub listable: bool,
    pub ltv_bps: u16,
    pub liq_threshold_bps: u16,
    pub liq_bonus_bps: u16,
    pub supply_cap: u64,
    pub inputs_hash: [u8; 32],
    pub model_version: [u8; 16],
    pub as_of: i64,
}

impl ParamsInput {
    /// Checks that hold for any sane set, whatever model produced it.
    pub fn validate(&self) -> Result<()> {
        require!(self.liq_threshold_bps <= MAX_THRESHOLD_BPS, RegistryError::ThresholdTooHigh);
        require!(self.liq_bonus_bps <= MAX_BONUS_BPS, RegistryError::BonusTooHigh);
        // A position liquidated at the threshold must hold enough collateral to pay the bonus.
        require!(
            (self.liq_threshold_bps as u64) * (BPS + self.liq_bonus_bps as u64) <= BPS * BPS,
            RegistryError::BonusUnpayable
        );
        if self.listable {
            require!(self.ltv_bps > 0, RegistryError::ZeroLtv);
            require!(self.ltv_bps < self.liq_threshold_bps, RegistryError::LtvNotBelowThreshold);
        } else {
            require!(self.ltv_bps == 0 && self.supply_cap == 0, RegistryError::UnlistedMustBeZero);
        }
        require!(self.as_of > 0, RegistryError::FromTheFuture);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ RegistryError::NotUpgradeAuthority)]
    pub program: Program<'info, crate::program::RiskRegistry>,
    #[account(constraint = program_data.upgrade_authority_address == Some(admin.key()) @ RegistryError::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ RegistryError::NotAdmin)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct UpsertParams<'info> {
    #[account(mut)]
    pub publisher: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = publisher @ RegistryError::NotPublisher)]
    pub config: Account<'info, Config>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init_if_needed,
        payer = publisher,
        space = 8 + RiskParams::INIT_SPACE,
        seeds = [PARAMS_SEED, mint.key().as_ref()],
        bump
    )]
    pub params: Account<'info, RiskParams>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ReadParams<'info> {
    #[account(seeds = [PARAMS_SEED, params.mint.as_ref()], bump = params.bump)]
    pub params: Account<'info, RiskParams>,
}

// ---------------------------------------------------------------------------------------
// Events and errors

#[event]
pub struct ConfigChanged {
    pub admin: Pubkey,
    pub publisher: Pubkey,
}

#[event]
pub struct ParamsUpdated {
    pub mint: Pubkey,
    pub listable: bool,
    pub ltv_bps: u16,
    pub liq_threshold_bps: u16,
    pub liq_bonus_bps: u16,
    pub supply_cap: u64,
    pub inputs_hash: [u8; 32],
    pub as_of: i64,
    pub sequence: u64,
}

#[error_code]
pub enum RegistryError {
    #[msg("Signer is not the program's upgrade authority")]
    NotUpgradeAuthority,
    #[msg("Signer is not the registry admin")]
    NotAdmin,
    #[msg("Signer is not the registry publisher")]
    NotPublisher,
    #[msg("Liquidation threshold is above the registry maximum")]
    ThresholdTooHigh,
    #[msg("Liquidation bonus is above the registry maximum")]
    BonusTooHigh,
    #[msg("At this threshold, collateral can't pay the liquidation bonus")]
    BonusUnpayable,
    #[msg("A listable mint needs a max LTV above zero")]
    ZeroLtv,
    #[msg("Max LTV must be below the liquidation threshold")]
    LtvNotBelowThreshold,
    #[msg("A mint that isn't listable must have zero LTV and zero supply cap")]
    UnlistedMustBeZero,
    #[msg("Parameters are dated in the future")]
    FromTheFuture,
    #[msg("Parameters are older than the ones stored")]
    OutOfOrder,
    #[msg("Counter overflow")]
    Overflow,
    #[msg("Parameters are older than the caller allows")]
    Stale,
    #[msg("Mint is not listable")]
    NotListable,
    #[msg("Loan is over max LTV")]
    OverMaxLtv,
    #[msg("Position is healthy: debt is below the liquidation threshold")]
    Healthy,
    #[msg("Deposit would pass the supply cap")]
    OverSupplyCap,
}
