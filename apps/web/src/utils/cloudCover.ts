/**
 * SHIM (1/12 2026, #314): molnigheten per trakt ur SMHI:s rutnät bor i
 * @vadkul/kontrakt (packages/kontrakt/src/cloudCover.ts), så appen kan räkna
 * molnen med samma kod. Hämtningen ligger i hooks/useCloudCover, ritningen i
 * components/v2/v2MapClouds.
 */
export {
    blendCloudThickness,
    CLOUD_COVER_TIME_POINT,
    cloudCoverAt,
    cloudCoverTimeFor,
    cloudCoverWeight,
    cloudThicknessForCover,
    COVER_COLS,
    COVER_ROWS,
    coverGridPos,
    createCloudCoverLoader,
    parseCloudCover,
    smhiCloudCoverUrl,
} from '@vadkul/kontrakt';
